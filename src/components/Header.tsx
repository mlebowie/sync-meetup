import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CalendarDays, Menu, MessageCircle, User } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import NotificationsPopover from './NotificationsPopover';
import BottomNav from './BottomNav';
import MobileSearchBar from './MobileSearchBar';
import { useSearch } from '@/context/SearchContext';
import HeaderSearch from './HeaderSearch';
import FeedbackDialog from './FeedbackDialog';
import { getUserProfile } from '@/lib/userProfile';
import syncWordmark from '@/assets/sync-wordmark-v2.png';
import { unreadChatCount, useConnectionsDb } from '@/lib/connectionsDb';

interface HeaderProps {
  onOpenMessages?: () => void;
}

export const HEADER_HEIGHT = 64;

/**
 * Where the header sits relative to the page:
 * - `overHero`: on top of a dark full-screen hero (marked with [data-header-overlay]), so logo and icons go light;
 * - `scrolled`: the hero is scrolling away, so a soft frosted backing keeps it readable; it stays fully
 *   see-through while the hero is pinned. Away from the hero the header is a solid dark sage bar.
 */
const useHeaderPosition = () => {
  const [state, setState] = useState({ overHero: false, scrolled: false });

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const hero = document.querySelector<HTMLElement>('[data-header-overlay]');
      const heroBottom = hero ? hero.getBoundingClientRect().bottom : 0;
      const overHero = !!hero && heroBottom > HEADER_HEIGHT;
      const scrolled = hero ? heroBottom < window.innerHeight - 1 : window.scrollY > 8;
      setState(s => (s.overHero === overHero && s.scrolled === scrolled ? s : { overHero, scrolled }));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // The hero mounts after the header, so check again once the page has rendered.
    const settle = window.setTimeout(update, 50);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return state;
};

const Header = ({ onOpenMessages }: HeaderProps) => {
  const unreadChats = unreadChatCount(useConnectionsDb());
  const [notifOpen, setNotifOpen] = useState(false);
  const [isGuest, setIsGuest] = useState(() => !getUserProfile());
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // Tablets and phones: search opened from the bottom bar, pinned under this header.
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { setQuery } = useSearch();
  const { pathname } = useLocation();
  const closeMobileSearch = useCallback(() => {
    setMobileSearchOpen(false);
    setQuery('');
  }, [setQuery]);
  const toggleMobileSearch = () => {
    if (mobileSearchOpen) return closeMobileSearch();
    // Render the field and focus it inside the tap itself, so phones open the keyboard straight away.
    flushSync(() => setMobileSearchOpen(true));
    searchInputRef.current?.focus();
  };
  useEffect(() => {
    setMobileSearchOpen(false);
  }, [pathname]);
  const { overHero, scrolled } = useHeaderPosition();

  useEffect(() => {
    const sync = () => setIsGuest(!getUserProfile());
    sync();
    window.addEventListener('sync:profile-changed', sync);
    return () => window.removeEventListener('sync:profile-changed', sync);
  }, []);

  // Every signed-in member sees the bell, so it's there on any device from the start; before their
  // first event it explains what will show up.
  const showNotifications = !isGuest;
  // Light icons over the hero photo; cream on the dark sage bar everywhere else.
  const iconTone = overHero
    ? 'text-hero-foreground hover:bg-[hsl(0_0%_100%/0.12)] hover:text-hero-foreground'
    : 'text-[#FFF5E8] hover:bg-[#FFF5E8]/10 hover:text-[#FFF5E8]';

  return (
    <>
    <header
      className={`sticky top-0 z-50 w-full transition-[background-color,backdrop-filter] duration-300 ${
        overHero ? (scrolled ? 'bg-[hsl(14_38%_13%/0.55)] backdrop-blur-lg' : 'bg-transparent') : 'bg-[#586964]'
      }`}
    >
      <div className="container grid h-16 grid-cols-[1fr_auto_1fr] items-center px-4 md:px-6">
        {/* Left: empty, balancing the menu on the right. Curators reach their queue at /curate (no link). */}
        <div />

        {/* Centre: the wordmark, light over the hero photo */}
        <Link to="/" className="flex items-center justify-center" aria-label="SYNC home">
          {overHero ? (
            <img src={syncWordmark} alt="SYNC" className="h-7 w-auto brightness-0 invert" />
          ) : (
            // The wordmark's shape filled with cream, so it matches the icons on the sage bar.
            <span
              role="img"
              aria-label="SYNC"
              className="block h-7 aspect-[1617/518] bg-[#FFF5E8]"
              style={{
                WebkitMaskImage: `url(${syncWordmark})`,
                maskImage: `url(${syncWordmark})`,
                WebkitMaskSize: 'contain',
                maskSize: 'contain',
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
              }}
            />
          )}
        </Link>

        <div className="flex items-center justify-end gap-1">
          {isGuest ? (
            // Logged out: one menu with the two ways in.
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className={iconTone} aria-label="Open menu">
                  <Menu className="h-6 w-6" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="min-w-[10rem]">
                <DropdownMenuItem asChild className="py-2.5 text-[15px] cursor-pointer">
                  <Link to="/login">Log in</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="py-2.5 text-[15px] cursor-pointer">
                  <Link to="/onboarding">Register</Link>
                </DropdownMenuItem>
                <DropdownMenuItem className="py-2.5 text-[15px] cursor-pointer" onSelect={() => setFeedbackOpen(true)}>
                  Send feedback
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            // Members: on desktop every tool sits up here. On tablets and phones only notifications and the
            // calendar stay; search, messages and profile move to the bottom bar.
            <>
              <HeaderSearch triggerClassName={`hidden lg:inline-flex ${iconTone}`} />
              <Button
                variant="ghost"
                size="icon"
                className={`relative hidden lg:inline-flex ${iconTone}`}
                onClick={onOpenMessages}
                title="Messages"
                aria-label={unreadChats > 0 ? `Messages, ${unreadChats} unread` : 'Messages'}
              >
                <MessageCircle className="h-5 w-5" />
                {unreadChats > 0 && (
                  <span
                    aria-hidden
                    className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#FFF5E8] text-[#586964] text-[10px] font-semibold leading-4 text-center"
                  >
                    {unreadChats > 9 ? '9+' : unreadChats}
                  </span>
                )}
              </Button>
              {showNotifications && (
                <NotificationsPopover
                  open={notifOpen}
                  onOpenChange={setNotifOpen}
                  triggerClassName={iconTone}
                  badgeClassName="bg-[#FFF5E8] text-[#586964]"
                />
              )}
              <Button variant="ghost" size="icon" className={iconTone} asChild title="Calendar">
                <Link to="/calendar" aria-label="Calendar">
                  <CalendarDays className="h-5 w-5" />
                </Link>
              </Button>
              <Button variant="ghost" size="icon" className={`hidden lg:inline-flex ${iconTone}`} asChild title="Profile">
                <Link to="/profile" aria-label="Profile">
                  <User className="h-5 w-5" />
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
    <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    {!isGuest && mobileSearchOpen && <MobileSearchBar ref={searchInputRef} onClose={closeMobileSearch} />}
    {!isGuest && (
      <BottomNav onOpenMessages={onOpenMessages} searchOpen={mobileSearchOpen} onToggleSearch={toggleMobileSearch} />
    )}
    </>
  );
};

export default Header;
