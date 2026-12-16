export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      attachments: {
        Row: {
          change_seq: number;
          change_txid: unknown;
          created_at: string;
          deleted_at: string | null;
          entry_id: string;
          height: number | null;
          id: string;
          mime_type: string;
          original_filename: string;
          size_bytes: number;
          storage_path: string;
          updated_at: string;
          user_id: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          deleted_at?: string | null;
          entry_id: string;
          height?: number | null;
          id?: string;
          mime_type: string;
          original_filename: string;
          size_bytes: number;
          storage_path: string;
          updated_at?: string;
          user_id?: string;
          width?: number | null;
        };
        Update: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          deleted_at?: string | null;
          entry_id?: string;
          height?: number | null;
          id?: string;
          mime_type?: string;
          original_filename?: string;
          size_bytes?: number;
          storage_path?: string;
          updated_at?: string;
          user_id?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'attachments_entry_id_user_id_fkey';
            columns: ['entry_id', 'user_id'];
            isOneToOne: false;
            referencedRelation: 'journal_entries';
            referencedColumns: ['id', 'user_id'];
          },
        ];
      };
      emotions: {
        Row: {
          id: number;
          stable_key: string;
        };
        ComputedFields: never;
        Insert: {
          id: number;
          stable_key: string;
        };
        Update: {
          id?: number;
          stable_key?: string;
        };
        Relationships: [];
      };
      entry_emotions: {
        Row: {
          change_seq: number;
          change_txid: unknown;
          created_at: string;
          emotion_id: number;
          entry_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          emotion_id: number;
          entry_id: string;
          user_id?: string;
        };
        Update: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          emotion_id?: number;
          entry_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'entry_emotions_emotion_id_fkey';
            columns: ['emotion_id'];
            isOneToOne: false;
            referencedRelation: 'emotions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'entry_emotions_entry_id_user_id_fkey';
            columns: ['entry_id', 'user_id'];
            isOneToOne: false;
            referencedRelation: 'journal_entries';
            referencedColumns: ['id', 'user_id'];
          },
        ];
      };
      entry_revisions: {
        Row: {
          content_snapshot: NonNullable<Json>;
          created_at: string;
          entry_id: string;
          id: string;
          revision: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          content_snapshot: NonNullable<Json>;
          created_at?: string;
          entry_id: string;
          id?: string;
          revision: number;
          user_id?: string;
        };
        Update: {
          content_snapshot?: NonNullable<Json>;
          created_at?: string;
          entry_id?: string;
          id?: string;
          revision?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'entry_revisions_entry_id_user_id_fkey';
            columns: ['entry_id', 'user_id'];
            isOneToOne: false;
            referencedRelation: 'journal_entries';
            referencedColumns: ['id', 'user_id'];
          },
        ];
      };
      entry_tags: {
        Row: {
          change_seq: number;
          change_txid: unknown;
          created_at: string;
          entry_id: string;
          tag_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          entry_id: string;
          tag_id: string;
          user_id?: string;
        };
        Update: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          entry_id?: string;
          tag_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'entry_tags_entry_id_user_id_fkey';
            columns: ['entry_id', 'user_id'];
            isOneToOne: false;
            referencedRelation: 'journal_entries';
            referencedColumns: ['id', 'user_id'];
          },
          {
            foreignKeyName: 'entry_tags_tag_id_user_id_fkey';
            columns: ['tag_id', 'user_id'];
            isOneToOne: false;
            referencedRelation: 'tags';
            referencedColumns: ['id', 'user_id'];
          },
        ];
      };
      journal_entries: {
        Row: {
          change_seq: number;
          change_txid: unknown;
          content_json: NonNullable<Json>;
          content_schema_version: number;
          content_text: string;
          created_at: string;
          deleted_at: string | null;
          entry_date: string;
          entry_timezone: string;
          id: string;
          is_favorite: boolean;
          journal_at: string;
          mood: number | null;
          revision: number;
          title: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          change_seq?: number;
          change_txid?: unknown;
          content_json?: NonNullable<Json>;
          content_schema_version?: number;
          content_text?: string;
          created_at?: string;
          deleted_at?: string | null;
          entry_date: string;
          entry_timezone?: string;
          id?: string;
          is_favorite?: boolean;
          journal_at?: string;
          mood?: number | null;
          revision?: number;
          title?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          change_seq?: number;
          change_txid?: unknown;
          content_json?: NonNullable<Json>;
          content_schema_version?: number;
          content_text?: string;
          created_at?: string;
          deleted_at?: string | null;
          entry_date?: string;
          entry_timezone?: string;
          id?: string;
          is_favorite?: boolean;
          journal_at?: string;
          mood?: number | null;
          revision?: number;
          title?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          change_seq: number;
          change_txid: unknown;
          created_at: string;
          display_name: string | null;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          display_name?: string | null;
          id: string;
          updated_at?: string;
        };
        Update: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          display_name?: string | null;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sync_tombstones: {
        Row: {
          change_seq: number;
          change_txid: unknown;
          created_at: string;
          id: number;
          row_key: NonNullable<Json>;
          table_name: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          id?: never;
          row_key: NonNullable<Json>;
          table_name: string;
          user_id: string;
        };
        Update: {
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          id?: never;
          row_key?: NonNullable<Json>;
          table_name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      tags: {
        Row: {
          change_seq: number;
          change_txid: unknown;
          color: string | null;
          created_at: string;
          deleted_at: string | null;
          id: string;
          name: string;
          normalized_name: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          change_seq?: number;
          change_txid?: unknown;
          color?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name: string;
          normalized_name: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          change_seq?: number;
          change_txid?: unknown;
          color?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name?: string;
          normalized_name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_preferences: {
        Row: {
          app_lock_enabled: boolean;
          change_seq: number;
          change_txid: unknown;
          created_at: string;
          editor_font_size: string;
          language: string;
          theme: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          app_lock_enabled?: boolean;
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          editor_font_size?: string;
          language?: string;
          theme?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          app_lock_enabled?: boolean;
          change_seq?: number;
          change_txid?: unknown;
          created_at?: string;
          editor_font_size?: string;
          language?: string;
          theme?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      delete_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      search_entries: {
        Args: { p_limit?: number; p_query: string };
        Returns: {
          change_seq: number;
          change_txid: unknown;
          content_json: NonNullable<Json>;
          content_schema_version: number;
          content_text: string;
          created_at: string;
          deleted_at: string | null;
          entry_date: string;
          entry_timezone: string;
          id: string;
          is_favorite: boolean;
          journal_at: string;
          mood: number | null;
          revision: number;
          title: string | null;
          updated_at: string;
          user_id: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'journal_entries';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      sync_horizon: { Args: Record<PropertyKey, never>; Returns: string };
      sync_pull: {
        Args: {
          p_after_seq: number;
          p_after_txid: string;
          p_horizon: string;
          p_limit?: number;
          p_table: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
