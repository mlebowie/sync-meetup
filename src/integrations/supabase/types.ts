export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      attendance: {
        Row: { confirmed_at: string | null; created_at: string; did_not_go_at: string | null; event_id: string; id: string; user_id: string }
        Insert: { confirmed_at?: string | null; created_at?: string; event_id: string; id?: string; user_id: string }
        Update: { confirmed_at?: string | null; created_at?: string; event_id?: string; id?: string; user_id?: string }
        Relationships: []
      }
      ticket_clicks: {
        Row: { clicked_at: string; event_id: string; user_id: string }
        Insert: { clicked_at?: string; event_id: string; user_id: string }
        Update: { clicked_at?: string; event_id?: string; user_id?: string }
        Relationships: []
      }
      chat_room_members: {
        Row: { joined_at: string; last_read_at: string | null; room_id: string; user_id: string }
        Insert: { joined_at?: string; last_read_at?: string | null; room_id: string; user_id: string }
        Update: { joined_at?: string; last_read_at?: string | null; room_id?: string; user_id?: string }
        Relationships: []
      }
      chat_rooms: {
        Row: { connection_id: string; created_at: string; id: string; last_message_at: string | null }
        Insert: { connection_id: string; created_at?: string; id?: string; last_message_at?: string | null }
        Update: { connection_id?: string; created_at?: string; id?: string; last_message_at?: string | null }
        Relationships: []
      }
      connections: {
        Row: { created_at: string; first_event_id: string | null; id: string; user_a: string; user_b: string }
        Insert: { created_at?: string; first_event_id?: string | null; id?: string; user_a: string; user_b: string }
        Update: { created_at?: string; first_event_id?: string | null; id?: string; user_a?: string; user_b?: string }
        Relationships: []
      }
      messages: {
        Row: { body: string; created_at: string; id: string; room_id: string; sender_id: string; media_height: number | null; media_path: string | null; media_type: string | null; media_width: number | null; reply_to_id: string | null }
        Insert: { body: string; created_at?: string; id?: string; room_id: string; sender_id: string; media_height?: number | null; media_path?: string | null; media_type?: string | null; media_width?: number | null; reply_to_id?: string | null }
        Update: { body?: string; created_at?: string; id?: string; room_id?: string; sender_id?: string; media_height?: number | null; media_path?: string | null; media_type?: string | null; media_width?: number | null; reply_to_id?: string | null }
        Relationships: []
      }
      event_messages: {
        Row: { id: string; event_id: string; sender_id: string; kind: string; body: string; created_at: string }
        Insert: { event_id: string; kind?: string; body: string }
        Update: never
        Relationships: []
      }
      event_invites: {
        Row: { id: string; event_id: string; inviter_id: string; invitee_id: string; status: string; created_at: string; responded_at: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      message_reactions: {
        Row: { message_id: string; room_id: string; user_id: string; emoji: string | null; updated_at: string }
        Insert: { message_id: string; room_id: string; user_id?: string; emoji?: string | null; updated_at?: string }
        Update: { message_id?: string; room_id?: string; user_id?: string; emoji?: string | null; updated_at?: string }
        Relationships: []
      }
      signals: {
        Row: { created_at: string; event_id: string; id: string; tagged_id: string; tagger_id: string }
        Insert: { created_at?: string; event_id: string; id?: string; tagged_id: string; tagger_id: string }
        Update: { created_at?: string; event_id?: string; id?: string; tagged_id?: string; tagger_id?: string }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          id: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          user_agent: string | null
          created_at: string
          last_used_at: string | null
        }
        Insert: {
          id?: string
          user_id?: string
          endpoint: string
          p256dh: string
          auth: string
          user_agent?: string | null
          created_at?: string
          last_used_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          endpoint?: string
          p256dh?: string
          auth?: string
          user_agent?: string | null
          created_at?: string
          last_used_at?: string | null
        }
        Relationships: []
      }
      event_photos: {
        Row: { id: string; event_id: string; user_id: string; path: string; caption: string | null; created_at: string }
        Insert: { id?: string; event_id: string; user_id?: string; path: string; caption?: string | null; created_at?: string }
        Update: { id?: string; event_id?: string; user_id?: string; path?: string; caption?: string | null; created_at?: string }
        Relationships: []
      }
      event_photo_likes: {
        Row: { photo_id: string; user_id: string; created_at: string }
        Insert: { photo_id: string; user_id?: string; created_at?: string }
        Update: { photo_id?: string; user_id?: string; created_at?: string }
        Relationships: []
      }
      event_reviews: {
        Row: {
          id: string
          user_id: string
          event_id: string
          rating: string
          review: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          event_id: string
          rating: string
          review?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          event_id?: string
          rating?: string
          review?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_suggestions: {
        Row: {
          created_at: string
          id: string
          note: string | null
          status: string
          url: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          status?: string
          url: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          status?: string
          url?: string
          user_id?: string | null
        }
        Relationships: []
      }
      event_templates: {
        Row: {
          id: string
          organizer_key: string
          title_key: string
          organizer_name: string | null
          title: string
          series_key: string | null
          description: string
          category: string | null
          organizer_bio: string | null
          image_url: string | null
          price_label: string | null
          women_only: boolean
          lgbtq_friendly: boolean
          pet_friendly: boolean
          last_event_id: string | null
          last_starts_at: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          organizer_key: string
          title_key: string
          organizer_name?: string | null
          title: string
          series_key?: string | null
          description: string
          category?: string | null
          organizer_bio?: string | null
          image_url?: string | null
          price_label?: string | null
          women_only?: boolean
          lgbtq_friendly?: boolean
          pet_friendly?: boolean
          last_event_id?: string | null
          last_starts_at?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          organizer_key?: string
          title_key?: string
          organizer_name?: string | null
          title?: string
          series_key?: string | null
          description?: string
          category?: string | null
          organizer_bio?: string | null
          image_url?: string | null
          price_label?: string | null
          women_only?: boolean
          lgbtq_friendly?: boolean
          pet_friendly?: boolean
          last_event_id?: string | null
          last_starts_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      event_scrape_runs: {
        Row: {
          created_at: string
          error_details: string | null
          events_upserted: number
          finished_at: string | null
          id: string
          lease_until: string | null
          paused_reason: string | null
          source_counts: Json
          started_at: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          error_details?: string | null
          events_upserted?: number
          finished_at?: string | null
          id?: string
          lease_until?: string | null
          paused_reason?: string | null
          source_counts?: Json
          started_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error_details?: string | null
          events_upserted?: number
          finished_at?: string | null
          id?: string
          lease_until?: string | null
          paused_reason?: string | null
          source_counts?: Json
          started_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      feedback: {
        Row: {
          created_at: string
          id: string
          kind: string
          message: string
          page: string | null
          ref: string | null
          status: string
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          message: string
          page?: string | null
          ref?: string | null
          status?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          message?: string
          page?: string | null
          ref?: string | null
          status?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      partner_organisers: {
        Row: {
          id: string
          name: string
          match: string
          register_url: string | null
          whatsapp_url: string | null
          bio: string | null
          host_message: string | null
          submit_token: string | null
          submit_enabled: boolean
          auto_merge: boolean
          private_events: boolean
          show_on_home: boolean
          other_names: string[]
          neighbourhood: string | null
          website_url: string | null
          instagram: string | null
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          match: string
          register_url?: string | null
          whatsapp_url?: string | null
          bio?: string | null
          host_message?: string | null
          submit_token?: string | null
          submit_enabled?: boolean
          auto_merge?: boolean
          private_events?: boolean
          show_on_home?: boolean
          other_names?: string[]
          neighbourhood?: string | null
          website_url?: string | null
          instagram?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          match?: string
          register_url?: string | null
          whatsapp_url?: string | null
          bio?: string | null
          host_message?: string | null
          submit_token?: string | null
          submit_enabled?: boolean
          auto_merge?: boolean
          private_events?: boolean
          show_on_home?: boolean
          other_names?: string[]
          neighbourhood?: string | null
          website_url?: string | null
          instagram?: string | null
          created_at?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          activity_level: string | null
          also_on: string[]
          auto_checked_at: string | null
          auto_published_at: string | null
          submitted_by: string | null
          attendee_count: number | null
          capacity: number | null
          category: string | null
          checkin_code: string | null
          late_window_until: string | null
          classified: boolean
          created_at: string
          description: string | null
          ends_at: string | null
          group_size: string | null
          id: string
          image_url: string | null
          intensity: string | null
          last_seen_at: string
          lat: number | null
          lgbtq_friendly: boolean
          lng: number | null
          location: string | null
          organizer_bio: string | null
          organizer_name: string | null
          organizer_url: string | null
          pet_friendly: boolean
          price_label: string | null
          recurrence: string
          register_url: string | null
          repeat_until: string | null
          review_note: string | null
          series_generated: boolean
          generate_dates: boolean
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          series_key: string | null
          source: string
          source_event_id: string
          source_url: string
          starts_at: string
          tags: string[]
          time_label: string | null
          title: string
          updated_at: string
          vibe: string
          venue_name: string | null
          neighbourhood: string | null
          whatsapp_url: string | null
          women_only: boolean
          good_first_event: boolean
          host_message: string | null
        }
        Insert: {
          activity_level?: string | null
          also_on?: string[]
          auto_checked_at?: string | null
          auto_published_at?: string | null
          submitted_by?: string | null
          attendee_count?: number | null
          capacity?: number | null
          category?: string | null
          checkin_code?: string | null
          late_window_until?: string | null
          classified?: boolean
          created_at?: string
          description?: string | null
          ends_at?: string | null
          group_size?: string | null
          id?: string
          image_url?: string | null
          intensity?: string | null
          last_seen_at?: string
          lat?: number | null
          lgbtq_friendly?: boolean
          lng?: number | null
          location?: string | null
          organizer_bio?: string | null
          organizer_name?: string | null
          organizer_url?: string | null
          pet_friendly?: boolean
          price_label?: string | null
          recurrence?: string
          register_url?: string | null
          repeat_until?: string | null
          review_note?: string | null
          series_generated?: boolean
          generate_dates?: boolean
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: string | null
          source: string
          source_event_id: string
          source_url: string
          starts_at: string
          tags?: string[]
          time_label?: string | null
          title: string
          updated_at?: string
          vibe?: string
          venue_name?: string | null
          neighbourhood?: string | null
          whatsapp_url?: string | null
          women_only?: boolean
          good_first_event?: boolean
          host_message?: string | null
        }
        Update: {
          activity_level?: string | null
          also_on?: string[]
          auto_checked_at?: string | null
          auto_published_at?: string | null
          submitted_by?: string | null
          attendee_count?: number | null
          capacity?: number | null
          category?: string | null
          checkin_code?: string | null
          late_window_until?: string | null
          classified?: boolean
          created_at?: string
          description?: string | null
          ends_at?: string | null
          group_size?: string | null
          id?: string
          image_url?: string | null
          intensity?: string | null
          last_seen_at?: string
          lat?: number | null
          lgbtq_friendly?: boolean
          lng?: number | null
          location?: string | null
          organizer_bio?: string | null
          organizer_name?: string | null
          organizer_url?: string | null
          pet_friendly?: boolean
          price_label?: string | null
          recurrence?: string
          register_url?: string | null
          repeat_until?: string | null
          review_note?: string | null
          series_generated?: boolean
          generate_dates?: boolean
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: string | null
          source?: string
          source_event_id?: string
          source_url?: string
          starts_at?: string
          tags?: string[]
          time_label?: string | null
          title?: string
          updated_at?: string
          vibe?: string
          venue_name?: string | null
          neighbourhood?: string | null
          whatsapp_url?: string | null
          women_only?: boolean
          good_first_event?: boolean
          host_message?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          date_of_birth: string | null
          email: string
          first_name: string
          id: string
          interests: string[]
          last_name: string
          location: string
          nationality: string
          neighborhood: string
          onboarded_at: string | null
          checkin_onboarding_at: string | null
          photo: string | null
          email_opt_out: boolean | null
          email_reminders: boolean
          email_weekly: boolean
          email_weekly_consent_at: string | null
          founding_member_no: number | null
          reminder_unsubscribe_token: string
          signup_ref: string | null
          social_preferences: Json | null
          social_style: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          date_of_birth?: string | null
          email?: string
          first_name?: string
          id: string
          interests?: string[]
          last_name?: string
          location?: string
          nationality?: string
          neighborhood?: string
          onboarded_at?: string | null
          checkin_onboarding_at?: string | null
          photo?: string | null
          email_opt_out?: boolean | null
          email_reminders?: boolean
          email_weekly?: boolean
          email_weekly_consent_at?: string | null
          founding_member_no?: number | null
          reminder_unsubscribe_token?: string
          signup_ref?: string | null
          social_preferences?: Json | null
          social_style?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          date_of_birth?: string | null
          email?: string
          first_name?: string
          id?: string
          interests?: string[]
          last_name?: string
          location?: string
          nationality?: string
          neighborhood?: string
          onboarded_at?: string | null
          checkin_onboarding_at?: string | null
          photo?: string | null
          email_opt_out?: boolean | null
          email_reminders?: boolean
          email_weekly?: boolean
          email_weekly_consent_at?: string | null
          founding_member_no?: number | null
          reminder_unsubscribe_token?: string
          signup_ref?: string | null
          social_preferences?: Json | null
          social_style?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      save_push_subscription: {
        Args: { p_endpoint: string; p_p256dh: string; p_auth: string; p_user_agent: string }
        Returns: undefined
      }
      event_photos_for: {
        Args: { p_event_ids: string[] }
        Returns: {
          id: string
          event_id: string
          user_id: string
          first_name: string | null
          avatar_url: string | null
          path: string
          caption: string | null
          likes: number
          liked_by_me: boolean
          created_at: string
        }[]
      }
      admin_event_reviews: {
        Args: { p_days_back?: number }
        Returns: {
          event_id: string
          rating: string
          review: string | null
          name: string | null
          photo: string | null
          created_at: string
        }[]
      }
      admin_push_log: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          title: string
          body: string
          url: string
          recipients: number
          everyone: boolean
          created_at: string
          sent_at: string | null
          members: number | null
          devices: number | null
          delivered: number | null
        }[]
      }
      admin_push_members: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
          name: string | null
          photo: string | null
          founding_member_no: number | null
          devices: number
        }[]
      }
      admin_send_push: {
        Args: { p_title: string; p_body: string; p_url?: string; p_user_ids?: string[] | null }
        Returns: string
      }
      admin_attendance: {
        Args: { p_days_back?: number }
        Returns: {
          event_id: string
          title: string
          starts_at: string
          organizer_name: string | null
          registered: number
          turned_up: number
          attendees: Json
        }[]
      }
      check_in: {
        Args: { p_code: string }
        Returns: string
      }
      pending_checkin_onboarding: {
        Args: Record<PropertyKey, never>
        Returns: {
          event_id: string
          checkin_code: string
          title: string
          organizer_name: string | null
          venue_name: string | null
          starts_at: string
          ended_at: string
          tag_until: string
          checked_in_count: number
        }[]
      }
      finish_checkin_onboarding: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      checkin_event: {
        Args: { p_code: string }
        Returns: {
          checked_in_count: number
          closes_at: string
          ends_at: string | null
          event_id: string
          image_url: string | null
          is_open: boolean
          location: string | null
          me_checked_in: boolean
          opens_at: string
          organizer_name: string | null
          starts_at: string
          title: string
          venue_name: string | null
        }[]
      }
      event_going: {
        Args: { p_event_ids: string[] }
        Returns: {
          event_id: string
          user_id: string
          first_name: string | null
          photo: string | null
          going_count: number
          attended_count: number
          shared_count: number
        }[]
      }
      my_checkins: {
        Args: { p_event_ids: string[] }
        Returns: {
          event_id: string
          title: string
          venue_name: string | null
          starts_at: string
          ends_at: string | null
          late_window_until: string | null
          code: string
        }[]
      }
      ensure_checkin_code: {
        Args: { p_event_id: string }
        Returns: string
      }
      confirm_attendance: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      decline_attendance: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      familiar_faces_going: {
        Args: { p_event_id: string }
        Returns: number
      }
      get_taggable_attendees: {
        Args: { p_event_id: string }
        Returns: { already_tagged: boolean; avatar_url: string | null; first_name: string; user_id: string }[]
      }
      my_chat_rooms: {
        Args: never
        Returns: {
          first_event_id: string | null
          first_name: string | null
          last_message_at: string | null
          other_user_id: string
          photo: string | null
          room_id: string
          unread: boolean
        }[]
      }
      remove_connection: {
        Args: { p_other_id: string; p_no_rematch?: boolean }
        Returns: undefined
      }
      shared_plan_events: {
        Args: { p_other_id: string }
        Returns: { event_id: string }[]
      }
      my_event_chats: {
        Args: never
        Returns: { event_id: string; closes_at: string; last_message_at: string | null; unread: boolean }[]
      }
      event_chat_messages: {
        Args: { p_event_id: string }
        Returns: { id: string; sender_id: string; first_name: string | null; photo: string | null; kind: string; body: string; created_at: string }[]
      }
      mark_event_chat_read: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      send_event_invites: {
        Args: { p_event_id: string; p_user_ids: string[] }
        Returns: string[]
      }
      withdraw_event_invites: {
        Args: { p_event_id: string; p_user_ids: string[] }
        Returns: undefined
      }
      decline_event_invites: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      my_event_invites: {
        Args: never
        Returns: { event_id: string; inviter_id: string; first_name: string | null; photo: string | null; created_at: string }[]
      }
      my_sent_invites: {
        Args: never
        Returns: { event_id: string; invitee_id: string; accepted: boolean }[]
      }
      my_match_blocks: {
        Args: never
        Returns: { user_id: string; first_name: string | null; photo: string | null; created_at: string }[]
      }
      allow_rematch: {
        Args: { p_other_id: string }
        Returns: undefined
      }
      admin_match_blocks: {
        Args: never
        Returns: {
          blocker_id: string
          blocked_id: string
          blocker_name: string | null
          blocked_name: string | null
          created_at: string
        }[]
      }
      unsubscribe_all_emails: {
        Args: { p_token: string }
        Returns: boolean
      }
      unsubscribe_tag_reminders: {
        Args: { p_token: string }
        Returns: boolean
      }
      unsubscribe_weekly_email: {
        Args: { p_token: string }
        Returns: boolean
      }
      my_events_to_tag: {
        Args: never
        Returns: { closes_at: string; confirmed: boolean; end_time: string; event_id: string }[]
      }
      add_event_also_on: {
        Args: { _id: string; _url: string }
        Returns: undefined
      }
      apply_partner_organisers: {
        Args: never
        Returns: number
      }
      organizer_avatars: {
        Args: never
        Returns: { name: string; avatar_url: string }[]
      }
      organizer_links: {
        Args: never
        Returns: { name: string; website_url: string | null; instagram: string | null }[]
      }
      community_partners: {
        Args: never
        Returns: { name: string; bio: string | null; neighbourhood: string | null; other_names: string[]; logo_url: string | null; photo_url: string | null; website_url: string | null; instagram: string | null }[]
      }
      clear_upcoming_series_dates: {
        Args: { _after: string; _series_key: string }
        Returns: number
      }
      extend_event_series: {
        Args: { _horizon_days?: number; _series_key?: string }
        Returns: number
      }
      remove_from_collection: {
        Args: { _event_id: string; _kind: string; _words?: string | null; _reason?: string | null }
        Returns: number
      }
      match_key: {
        Args: { _text: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
