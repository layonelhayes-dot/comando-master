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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ksi_access_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decision: string
          expires_at: string
          id: string
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decision?: string
          expires_at?: string
          id?: string
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decision?: string
          expires_at?: string
          id?: string
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      ksi_chat_messages: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      ksi_members: {
        Row: {
          approved_at: string | null
          created_at: string
          email: string
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          created_at?: string
          email: string
          role?: string
          status?: string
          user_id: string
        }
        Update: {
          approved_at?: string | null
          created_at?: string
          email?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      ksi_operation_approvals: {
        Row: {
          action: string
          approval_id: string
          branch: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          issued_at: string
          project: string
          request_digest: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          approval_id: string
          branch?: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          issued_at?: string
          project: string
          request_digest: string
          user_id: string
        }
        Update: {
          action?: string
          approval_id?: string
          branch?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          issued_at?: string
          project?: string
          request_digest?: string
          user_id?: string
        }
        Relationships: []
      }
      ksi_project_chat_messages: {
        Row: {
          agent: string | null
          body: string
          chat_id: string
          created_at: string
          id: string
          ordinal: number
          repository: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent?: string | null
          body: string
          chat_id: string
          created_at?: string
          id?: string
          ordinal: number
          repository: string
          role: string
          user_id: string
        }
        Update: {
          agent?: string | null
          body?: string
          chat_id?: string
          created_at?: string
          id?: string
          ordinal?: number
          repository?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ksi_project_chat_messages_chat_id_user_id_repository_fkey"
            columns: ["chat_id", "user_id", "repository"]
            isOneToOne: false
            referencedRelation: "ksi_project_chats"
            referencedColumns: ["id", "user_id", "repository"]
          },
        ]
      }
      ksi_project_chats: {
        Row: {
          created_at: string
          id: string
          last_message_at: string | null
          repository: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string | null
          repository: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string | null
          repository?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ksi_signup_rate_limits: {
        Row: {
          attempts: number
          bucket_key: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempts: number
          bucket_key: string
          window_started_at: string
        }
        Update: {
          attempts?: number
          bucket_key?: string
          window_started_at?: string
        }
        Relationships: []
      }
      stinger_project_memory: {
        Row: {
          content: string
          created_at: string
          id: string
          memory_key: string
          project: string
          source_task_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          memory_key: string
          project: string
          source_task_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          memory_key?: string
          project?: string
          source_task_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stinger_project_memory_source_task_id_fkey"
            columns: ["source_task_id"]
            isOneToOne: false
            referencedRelation: "stinger_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      stinger_tasks: {
        Row: {
          attempts: number
          available_at: string
          checkpoint: NonNullable<Json>
          context: string
          created_at: string
          evidence: NonNullable<Json>
          id: string
          idempotency_key: string
          lease_until: string | null
          max_attempts: number
          project: string
          request: string
          state: string
          step: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          checkpoint?: NonNullable<Json>
          context?: string
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          idempotency_key: string
          lease_until?: string | null
          max_attempts?: number
          project: string
          request: string
          state?: string
          step?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          available_at?: string
          checkpoint?: NonNullable<Json>
          context?: string
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          idempotency_key?: string
          lease_until?: string | null
          max_attempts?: number
          project?: string
          request?: string
          state?: string
          step?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ksi_claim_stinger_task: {
        Args: { p_lease_seconds?: number; p_user_id: string }
        Returns: {
          attempts: number
          available_at: string
          checkpoint: NonNullable<Json>
          context: string
          created_at: string
          evidence: NonNullable<Json>
          id: string
          idempotency_key: string
          lease_until: string | null
          max_attempts: number
          project: string
          request: string
          state: string
          step: string
          title: string
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "stinger_tasks"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      ksi_consume_signup_limit: {
        Args: {
          p_bucket_key: string
          p_max_attempts: number
          p_window_seconds: number
        }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
