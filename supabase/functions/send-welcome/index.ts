// SYNC · Edge Function "send-welcome"
// Sends one welcome email to every new member who hasn't had one yet.
// Runs every 10 minutes from pg_cron (job "sync-send-welcome").
//   · Founding Members (founding_member_no 1–100) get "welcome_1": "You're one of SYNC's first 100".
//   · Everyone after (no founding number) gets "welcome_std": "Welcome to SYNC".
// Nobody gets both: each member is checked against both email keys in email_log.
// Picks three events automatically: "good first event" picks first, then the soonest
// approved events. Mon–Thu signups get the rest of this week; Fri–Sun signups get next Mon–Sun.
//
// Secrets to set in Supabase → Edge Functions → Secrets:
//   RESEND_API_KEY, FROM_EMAIL, REPLY_TO, UNSUBSCRIBE_EMAIL, CRON_SECRET
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.)

const env = (k: string) => Deno.env.get(k) ?? "";
const SUPABASE_URL = env("SUPABASE_URL");
const SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const KEY_FOUNDING = "welcome_1";
const KEY_STD = "welcome_std";
const SUBJECT_FOUNDING = "You're one of SYNC's first 100";
const SUBJECT_STD = "Welcome to SYNC";
// Only members who sign up from this moment get the standard email (protects older accounts).
const STD_START = "2026-12-17T00:00:00Z";
const APP = "https://www.sync-meetup.app";
// The ruby wordmark (winter palette), served by the site from public/.
const LOGO = `${APP}/sync-wordmark-ruby.png`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Kind = "founding" | "std";
type Member = {
  id: string; first_name: string | null; email: string; founding_member_no: number | null;
  reminder_unsubscribe_token: string | null;
};
type Ev = {
  id: string; title: string; starts_at: string; vibe: string | null;
  price_label: string | null; image_url: string | null; organizer_name: string | null;
};

async function sb(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = {
    apikey: SERVICE_KEY,
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> ?? {}),
  };
  if (SERVICE_KEY.startsWith("eyJ")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.status === 204 || res.status === 201 ? null : res.json();
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

const when = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Lisbon" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" });
  return `${day}, ${time}`;
};
const cap = (s: string | null) => (s ? s[0].toUpperCase() + s.slice(1) : "");

// Instagram/Facebook CDN links expire after a few days: skip those photos.
const usableImage = (u: string | null) => !!u && !/cdninstagram\.com|fbcdn\.net/.test(u);

// Which week to pick from, in Porto time:
//   Mon–Thu signups → the rest of the current week (now + 3h until Sunday 23:59)
//   Fri–Sun signups → the coming week (next Monday 00:00 until that Sunday 23:59)
function eventWindow(now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Lisbon", year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric", weekday: "short", hourCycle: "h23",
    }).formatToParts(now).map((x) => [x.type, x.value]),
  );
  const wd = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday); // 0 = Monday
  const localAsUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offset = Math.round((localAsUtc - now.getTime()) / 9e5) * 9e5; // Lisbon ahead of UTC, in ms
  const DAY = 864e5;
  const monday = Date.UTC(+p.year, +p.month - 1, +p.day) - offset - wd * DAY; // this Monday 00:00 Lisbon
  const nextWeek = wd >= 4; // Friday, Saturday or Sunday
  const from = nextWeek ? monday + 7 * DAY : now.getTime() + 3 * 3600e3;
  const to = (nextWeek ? monday + 14 * DAY : monday + 7 * DAY) - 1000;
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString(), nextWeek };
}

async function pickEvents(): Promise<{ events: Ev[]; nextWeek: boolean }> {
  const { from, to, nextWeek } = eventWindow();
  const base = `events?select=id,title,starts_at,vibe,price_label,image_url,organizer_name` +
    `&review_status=eq.approved&starts_at=gte.${from}&starts_at=lte.${to}&order=starts_at.asc`;
  const firsts: Ev[] = await sb(`${base}&good_first_event=is.true&limit=3`);
  if (firsts.length >= 3) return { events: firsts, nextWeek };
  const rest: Ev[] = await sb(`${base}&limit=20`);
  const picked = [...firsts];
  // Prefer events with a usable photo when filling the gaps.
  for (const e of [...rest.filter((e) => usableImage(e.image_url)), ...rest]) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.id === e.id)) picked.push(e);
  }
  return { events: picked, nextWeek };
}

// Same check as send-tag-reminders: the caller must hold the service role key.
async function isServiceKey(token: string): Promise<boolean> {
  if (!token.startsWith("eyJ") && !token.startsWith("sb_secret_")) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: token, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function eventCard(e: Ev, last: boolean) {
  const link = `${APP}/?event=${e.id}&amp;ref=email-welcome`;
  const meta = [when(e.starts_at), cap(e.vibe), e.price_label].filter(Boolean).map(esc).join(" · ");
  const photo = usableImage(e.image_url)
    ? `<tr><td align="center" bgcolor="#F0E7E4" style="padding:0;line-height:0;font-size:0;background:#F0E7E4;border-radius:12px 12px 0 0;">
<a href="${link}"><img src="${esc(e.image_url)}" width="496" alt="${esc(e.title)}" style="display:block;width:100%;max-width:496px;height:auto;border:0;border-radius:12px 12px 0 0;"></a>
</td></tr>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 ${last ? 28 : 16}px 0;background:#F0E7E4;border-radius:12px;overflow:hidden;box-shadow:0 2px 10px rgba(80,30,42,0.08);">
${photo}
<tr><td style="padding:14px 16px 16px 16px;">
<a href="${link}" style="display:block;font-weight:700;font-size:17px;line-height:1.35;color:#1F110C;text-decoration:none;">${esc(e.title)}</a>
<div style="margin-top:4px;font-size:14px;color:#586A66;">${meta}</div>
<a href="${link}" style="display:inline-block;margin-top:8px;font-size:14px;font-weight:600;color:#701C30;text-decoration:underline;">View event</a>
</td></tr></table>`;
}

// The parts that differ between the two welcome emails.
function copyFor(kind: Kind, first: string, no: string) {
  if (kind === "founding") {
    return {
      subject: SUBJECT_FOUNDING,
      heading: `Welcome, Founding Member ${no}`,
      intro: [
        "Thank you for joining SYNC so early. As one of our first 100 members, you will watch the app take shape and help decide where it goes next.",
        "SYNC exists for a simple reason. Finding events in Porto is easy enough; turning the people you meet there into familiar faces is not. So the app does two things: it shows you what is on, and it helps you stay in touch with the people you genuinely click with.",
      ],
      introHtml: "",
    };
  }
  return {
    subject: SUBJECT_STD,
    heading: first === "there" ? "Welcome to SYNC" : `Welcome to SYNC, ${first}`,
    intro: [
      "Thank you for joining SYNC. Finding events in Porto is easy enough; seeing the same faces a second time is what turns a new city into a familiar one. That is what SYNC is built for: it shows you what is on, and it helps you stay in touch with the people you genuinely click with.",
    ],
    // The 90-day journey in three steps, set as a quiet grey-pink panel (no icons).
    introHtml: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px 0;background:#F0E7E4;border-radius:12px;">
<tr><td style="padding:16px 18px;">
<div style="font-weight:600;font-size:15px;color:#586A66;margin-bottom:6px;">Your first 90 days, in three steps</div>
<div style="font-size:15px;line-height:1.7;color:#586A66;">1. Show up to something.<br>2. Tag who you clicked with.<br>3. Meet them again somewhere new.</div>
</td></tr></table>`,
  };
}

function render(m: Member, kind: Kind, events: Ev[], nextWeek = false) {
  const week = nextWeek ? "next week" : "this week";
  const first = esc((m.first_name ?? "").trim().split(/\s+/)[0] || "there");
  const no = String(m.founding_member_no ?? "").padStart(3, "0");
  const c = copyFor(kind, first, no);
  // Visible link: the app's unsubscribe page. Mail-app button: one-click POST to this function.
  const mailtoUnsub = `mailto:${env("UNSUBSCRIBE_EMAIL")}?subject=Unsubscribe`;
  const tok = m.reminder_unsubscribe_token && UUID.test(m.reminder_unsubscribe_token) ? m.reminder_unsubscribe_token : null;
  const unsub = tok ? `${APP}/unsubscribe?token=${tok}&list=all` : mailtoUnsub;
  const oneClick = tok ? `${SUPABASE_URL}/functions/v1/send-welcome?unsubscribe=${tok}` : "";
  const picks = events.length
    ? `<p style="margin:0 0 12px 0;font-weight:600;color:#5F716D;">${events.length === 1 ? "One" : events.length === 2 ? "Two" : "Three"} I would go to ${week}</p>
${events.map((e, i) => eventCard(e, i === events.length - 1)).join("\n")}`
    : "";
  const introParas = c.intro.map((t, i) =>
    `<p style="margin:0 0 ${i === c.intro.length - 1 ? 24 : 16}px 0;">${t}</p>`).join("\n");
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${c.subject}</title></head>
<body style="margin:0;padding:0;background:#FCFAF3;">
<div style="display:none;max-height:0;overflow:hidden;">Things on in Porto ${week}, picked by hand.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FCFAF3;"><tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td style="padding:0 8px 24px 8px;">
<img src="${LOGO}" width="120" alt="SYNC" style="display:block;width:120px;height:auto;border:0;">
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;box-shadow:0 2px 12px rgba(80,30,42,0.08);">
<tr><td style="padding:32px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.65;color:#6D6D6D;">
<h1 style="margin:0 0 8px 0;font-family:'Open Sauce One','Open Sauce Sans',Inter,Helvetica,Arial,sans-serif;font-size:26px;line-height:1.25;font-weight:700;color:#701C30;">${c.heading}</h1>
<p style="margin:0 0 24px 0;font-size:16px;color:#5F716D;">Your first familiar faces, in 90 days.</p>
<p style="margin:0 0 16px 0;">Hi ${first},</p>
${introParas}
${c.introHtml}
${picks}
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 24px 0;"><tr><td align="center" style="background:#701C30;border-radius:999px;">
<a href="${APP}/?ref=email-welcome" style="display:block;padding:14px 24px;line-height:20px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:19px;font-weight:700;color:#FFF5E8;text-decoration:none;">See What's On This Week</a>
</td></tr></table>
<p style="margin:0 0 24px 0;">Tap Attend on one of them and you will join its group chat, so you can say hello before you arrive.</p>
<p style="margin:0 0 4px 0;">See you out there,</p>
<p style="margin:0;color:#6D6D6D;">Emilie<br><span style="color:#5F716D;">Founder, SYNC</span></p>
</td></tr></table>
<p style="max-width:520px;margin:20px auto 0 auto;font-family:Inter,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#6D6D6D;text-align:center;">You are receiving this because you created a SYNC account in Porto.<br><a href="${esc(unsub)}" style="color:#701C30;">Unsubscribe</a></p>
</td></tr></table>
</body></html>`;
  const text = [
    c.heading, "", `Hi ${first},`, "",
    ...c.intro.flatMap((t) => [t, ""]),
    ...(kind === "std" ? ["Your first 90 days, in three steps:", "1. Show up to something.", "2. Tag who you clicked with.", "3. Meet them again somewhere new.", ""] : []),
    ...(events.length ? [`${nextWeek ? "Next week" : "This week"} in Porto:`, ...events.map((e) => `- ${e.title} · ${when(e.starts_at)} · ${APP}/?event=${e.id}&ref=email-welcome`), ""] : []),
    `See what's on this week: ${APP}/?ref=email-welcome`, "", "See you out there,", "Emilie", "Founder, SYNC", "",
    `Unsubscribe: ${unsub}`,
  ].join("\n");
  return { subject: c.subject, html, text, oneClick, mailtoUnsub };
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // One-click unsubscribe (RFC 8058) from the List-Unsubscribe header. Needs no sign-in:
  // the token is private to the member. Turns off all SYNC emails for them.
  const unsubscribe = url.searchParams.get("unsubscribe");
  if (unsubscribe !== null) {
    if (req.method !== "POST" || !UUID.test(unsubscribe)) return Response.json({ ok: false }, { status: 400 });
    try {
      const matched = await sb("rpc/unsubscribe_all_emails", { method: "POST", body: JSON.stringify({ p_token: unsubscribe }) });
      return Response.json({ ok: true, matched });
    } catch {
      return Response.json({ ok: false }, { status: 500 });
    }
  }

  // Started by the database job public.run_welcome_emails() (service role key from the vault),
  // or by the old x-cron-secret header if CRON_SECRET is set.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const cronOk = !!env("CRON_SECRET") && req.headers.get("x-cron-secret") === env("CRON_SECRET");
  if (!cronOk && !(await isServiceKey(token))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const testTo = url.searchParams.get("test"); // ?test=you@example.com sends one preview only
  const testKind: Kind = url.searchParams.get("kind") === "std" ? "std" : "founding"; // &kind=std previews the standard email

  try {
    // New members who finished onboarding (have a first name) or signed up 30+ minutes ago.
    const cutoff = new Date(Date.now() - 30 * 60e3).toISOString();
    const common = `select=id,first_name,email,founding_member_no,created_at,reminder_unsubscribe_token` +
      `&email=not.is.null&email_opt_out=not.is.true&or=(first_name.not.is.null,created_at.lte.${cutoff})`;
    const founding: Member[] = await sb(
      `profiles?${common}&founding_member_no=not.is.null&order=founding_member_no.asc&limit=100`,
    );
    const standard: Member[] = await sb(
      `profiles?${common}&founding_member_no=is.null&created_at=gte.${STD_START}&order=created_at.asc&limit=100`,
    );
    const sent: { user_id: string }[] = await sb(
      `email_log?select=user_id&email_key=in.(${KEY_FOUNDING},${KEY_STD})`,
    );
    const done = new Set(sent.map((r) => r.user_id));

    let queue: { m: Member; kind: Kind }[];
    if (testTo) {
      const sample = testKind === "std"
        ? (standard[0] ?? (founding[0] ? { ...founding[0], founding_member_no: null } : null))
        : founding[0];
      queue = sample ? [{ m: sample, kind: testKind }] : [];
    } else {
      queue = [
        ...founding.filter((m) => !done.has(m.id)).map((m) => ({ m, kind: "founding" as Kind })),
        ...standard.filter((m) => !done.has(m.id)).map((m) => ({ m, kind: "std" as Kind })),
      ];
    }
    if (!queue.length) return Response.json({ sent: 0 });

    const { events, nextWeek } = await pickEvents();
    let ok = 0;
    const errors: string[] = [];
    for (const { m, kind } of queue.slice(0, 20)) { // at most 20 per run; the next run picks up the rest
      const emailKey = kind === "founding" ? KEY_FOUNDING : KEY_STD;
      const { subject, html, text, oneClick, mailtoUnsub } = render(m, kind, events, nextWeek);
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env("RESEND_API_KEY")}`,
          "Content-Type": "application/json",
          "Idempotency-Key": testTo ? `${emailKey}-test-${Date.now()}` : `${emailKey}-${m.id}`,
        },
        body: JSON.stringify({
          from: env("FROM_EMAIL"),
          to: [testTo ?? m.email],
          reply_to: env("REPLY_TO") || undefined,
          subject: testTo ? `[TEST] ${subject}` : subject,
          html, text,
          headers: oneClick
            ? { "List-Unsubscribe": `<${oneClick}>, <${mailtoUnsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
            : { "List-Unsubscribe": `<${mailtoUnsub}>` },
          tags: [{ name: "email_key", value: emailKey }],
        }),
      });
      const body = await res.json();
      if (!res.ok) { errors.push(`${kind} ${m.founding_member_no ?? m.id}: ${JSON.stringify(body)}`); continue; }
      if (!testTo) {
        await sb("email_log", {
          method: "POST",
          headers: { Prefer: "resolution=ignore-duplicates" },
          body: JSON.stringify({ user_id: m.id, email_key: emailKey, resend_id: body.id }),
        });
      }
      ok++;
      await new Promise((r) => setTimeout(r, 600));
    }
    return Response.json({ sent: ok, errors, nextWeek, events: events.map((e) => e.title) });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 });
  }
});
