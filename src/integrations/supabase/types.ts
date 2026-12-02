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
      agenda_checks: {
        Row: {
          created_by: string
          done: boolean
          item_key: string
          occurrence_date: string
          record_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_by: string
          done?: boolean
          item_key: string
          occurrence_date: string
          record_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_by?: string
          done?: boolean
          item_key?: string
          occurrence_date?: string
          record_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agenda_checks_record_id_workspace_id_fkey"
            columns: ["record_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "agenda_records"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "agenda_checks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_notes: {
        Row: {
          archived: boolean
          content: string
          created_at: string
          created_by: string
          id: string
          pinned: boolean
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          content?: string
          created_at?: string
          created_by: string
          id?: string
          pinned?: boolean
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          archived?: boolean
          content?: string
          created_at?: string
          created_by?: string
          id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agenda_notes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_records: {
        Row: {
          archived_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string
          description: string
          favorite: boolean
          id: string
          items: NonNullable<Json>
          kind: string
          recurrence: string
          reminder: boolean
          start_date: string
          time: string
          title: string
          updated_at: string
          work_details: NonNullable<Json>
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by: string
          description?: string
          favorite?: boolean
          id?: string
          items?: NonNullable<Json>
          kind: string
          recurrence?: string
          reminder?: boolean
          start_date: string
          time?: string
          title: string
          updated_at?: string
          work_details?: NonNullable<Json>
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string
          description?: string
          favorite?: boolean
          id?: string
          items?: NonNullable<Json>
          kind?: string
          recurrence?: string
          reminder?: boolean
          start_date?: string
          time?: string
          title?: string
          updated_at?: string
          work_details?: NonNullable<Json>
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agenda_records_contact_workspace_fkey"
            columns: ["contact_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "agenda_records_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_tool_state: {
        Row: {
          id: string
          payload: NonNullable<Json>
          tool_key: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          payload?: NonNullable<Json>
          tool_key: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          id?: string
          payload?: NonNullable<Json>
          tool_key?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agenda_tool_state_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          after_data: Json | null
          before_data: Json | null
          created_at: string
          id: number
          metadata: NonNullable<Json>
          resource_id: string | null
          resource_type: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          id?: never
          metadata?: NonNullable<Json>
          resource_id?: string | null
          resource_type?: string | null
          workspace_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          id?: never
          metadata?: NonNullable<Json>
          resource_id?: string | null
          resource_type?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          archived_at: string | null
          birthday: string | null
          birthday_favorite: boolean
          birthday_reminder: boolean
          category: string
          company_name: string | null
          contact_type: string
          created_at: string
          created_by: string
          email: string
          id: string
          legal_name: string | null
          name: string
          notes: string
          phone: string
          subcategory: string
          tax_id: string | null
          updated_at: string
          updated_by: string | null
          website: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          birthday?: string | null
          birthday_favorite?: boolean
          birthday_reminder?: boolean
          category?: string
          company_name?: string | null
          contact_type?: string
          created_at?: string
          created_by: string
          email?: string
          id?: string
          legal_name?: string | null
          name: string
          notes?: string
          phone?: string
          subcategory?: string
          tax_id?: string | null
          updated_at?: string
          updated_by?: string | null
          website?: string
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          birthday?: string | null
          birthday_favorite?: boolean
          birthday_reminder?: boolean
          category?: string
          company_name?: string | null
          contact_type?: string
          created_at?: string
          created_by?: string
          email?: string
          id?: string
          legal_name?: string | null
          name?: string
          notes?: string
          phone?: string
          subcategory?: string
          tax_id?: string | null
          updated_at?: string
          updated_by?: string | null
          website?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_amendments: {
        Row: {
          amendment_number: number
          contract_id: string
          created_at: string
          created_by: string
          description: string
          effective_on: string
          id: string
          terms_snapshot: NonNullable<Json>
          title: string
          value_delta_cents: number | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amendment_number: number
          contract_id: string
          created_at?: string
          created_by: string
          description: string
          effective_on: string
          id?: string
          terms_snapshot?: NonNullable<Json>
          title: string
          value_delta_cents?: number | null
          workspace_id: string
        }
        Update: {
          amendment_number?: number
          contract_id?: string
          created_at?: string
          created_by?: string
          description?: string
          effective_on?: string
          id?: string
          terms_snapshot?: NonNullable<Json>
          title?: string
          value_delta_cents?: number | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_amendments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_amendments_workspace_id_contract_id_fkey"
            columns: ["workspace_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contract_amendments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_documents: {
        Row: {
          amendment_id: string | null
          checksum_sha256: string | null
          contract_id: string
          created_at: string
          created_by: string
          document_type: string
          id: string
          mime_type: string
          original_name: string
          size_bytes: number
          storage_path: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amendment_id?: string | null
          checksum_sha256?: string | null
          contract_id: string
          created_at?: string
          created_by: string
          document_type: string
          id?: string
          mime_type: string
          original_name: string
          size_bytes: number
          storage_path: string
          workspace_id: string
        }
        Update: {
          amendment_id?: string | null
          checksum_sha256?: string | null
          contract_id?: string
          created_at?: string
          created_by?: string
          document_type?: string
          id?: string
          mime_type?: string
          original_name?: string
          size_bytes?: number
          storage_path?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_documents_amendment_same_contract_fk"
            columns: ["workspace_id", "contract_id", "amendment_id"]
            isOneToOne: false
            referencedRelation: "contract_amendments"
            referencedColumns: ["workspace_id", "contract_id", "id"]
          },
          {
            foreignKeyName: "contract_documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_documents_workspace_id_amendment_id_fkey"
            columns: ["workspace_id", "amendment_id"]
            isOneToOne: false
            referencedRelation: "contract_amendments"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contract_documents_workspace_id_contract_id_fkey"
            columns: ["workspace_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contract_documents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_events: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string
          event_on: string
          event_type: string
          id: string
          payload: NonNullable<Json>
          summary: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          created_by: string
          event_on?: string
          event_type: string
          id?: string
          payload?: NonNullable<Json>
          summary: string
          workspace_id: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string
          event_on?: string
          event_type?: string
          id?: string
          payload?: NonNullable<Json>
          summary?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_events_workspace_id_contract_id_fkey"
            columns: ["workspace_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contract_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_obligations: {
        Row: {
          completed_at: string | null
          completed_by: string | null
          contract_id: string
          created_at: string
          created_by: string
          description: string
          due_on: string
          id: string
          reminder_days: number[]
          responsible_user_id: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_by?: string | null
          contract_id: string
          created_at?: string
          created_by: string
          description?: string
          due_on: string
          id?: string
          reminder_days?: number[]
          responsible_user_id?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          completed_at?: string | null
          completed_by?: string | null
          contract_id?: string
          created_at?: string
          created_by?: string
          description?: string
          due_on?: string
          id?: string
          reminder_days?: number[]
          responsible_user_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_obligations_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_obligations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_obligations_responsible_user_id_fkey"
            columns: ["responsible_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_obligations_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_obligations_workspace_id_contract_id_fkey"
            columns: ["workspace_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contract_obligations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_parties: {
        Row: {
          address_snapshot: NonNullable<Json>
          contact_id: string | null
          contract_id: string
          created_at: string
          created_by: string
          display_name: string
          email: string
          id: string
          legal_name: string
          notes: string
          party_role: string
          phone: string
          tax_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address_snapshot?: NonNullable<Json>
          contact_id?: string | null
          contract_id: string
          created_at?: string
          created_by: string
          display_name: string
          email?: string
          id?: string
          legal_name?: string
          notes?: string
          party_role: string
          phone?: string
          tax_id?: string
          workspace_id: string
        }
        Update: {
          address_snapshot?: NonNullable<Json>
          contact_id?: string | null
          contract_id?: string
          created_at?: string
          created_by?: string
          display_name?: string
          email?: string
          id?: string
          legal_name?: string
          notes?: string
          party_role?: string
          phone?: string
          tax_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_parties_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_parties_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contract_parties_workspace_id_contract_id_fkey"
            columns: ["workspace_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contract_parties_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          archived_at: string | null
          auto_renew: boolean
          code: string
          contract_type: string
          created_at: string
          created_by: string
          currency: string
          ends_on: string | null
          finance_sales_contract_id: string | null
          id: string
          notice_days: number
          object_description: string
          renewal_period_months: number | null
          responsible_user_id: string
          signed_on: string | null
          starts_on: string | null
          status: string
          summary: string
          terminated_on: string | null
          termination_reason: string
          title: string
          total_value_cents: number | null
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          auto_renew?: boolean
          code: string
          contract_type: string
          created_at?: string
          created_by: string
          currency?: string
          ends_on?: string | null
          finance_sales_contract_id?: string | null
          id?: string
          notice_days?: number
          object_description?: string
          renewal_period_months?: number | null
          responsible_user_id: string
          signed_on?: string | null
          starts_on?: string | null
          status?: string
          summary?: string
          terminated_on?: string | null
          termination_reason?: string
          title: string
          total_value_cents?: number | null
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          auto_renew?: boolean
          code?: string
          contract_type?: string
          created_at?: string
          created_by?: string
          currency?: string
          ends_on?: string | null
          finance_sales_contract_id?: string | null
          id?: string
          notice_days?: number
          object_description?: string
          renewal_period_months?: number | null
          responsible_user_id?: string
          signed_on?: string | null
          starts_on?: string | null
          status?: string
          summary?: string
          terminated_on?: string | null
          termination_reason?: string
          title?: string
          total_value_cents?: number | null
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contracts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_responsible_user_id_fkey"
            columns: ["responsible_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_workspace_id_finance_sales_contract_id_fkey"
            columns: ["workspace_id", "finance_sales_contract_id"]
            isOneToOne: false
            referencedRelation: "finance_sales_contracts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contracts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      extra_income_earning_payments: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string
          earning_id: string
          id: string
          idempotency_key: string
          paid_at: string
          payment_reference: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          created_by: string
          earning_id: string
          id?: string
          idempotency_key?: string
          paid_at: string
          payment_reference?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string
          earning_id?: string
          id?: string
          idempotency_key?: string
          paid_at?: string
          payment_reference?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_income_earning_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_earning_payments_workspace_id_earning_id_fkey"
            columns: ["workspace_id", "earning_id"]
            isOneToOne: false
            referencedRelation: "extra_income_earnings"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "extra_income_earning_payments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      extra_income_earnings: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string
          description: string
          earning_type: string
          id: string
          occurred_on: string
          shift_id: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          created_by: string
          description?: string
          earning_type: string
          id?: string
          occurred_on?: string
          shift_id: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string
          description?: string
          earning_type?: string
          id?: string
          occurred_on?: string
          shift_id?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_income_earnings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_earnings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_earnings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_earnings_workspace_id_shift_id_fkey"
            columns: ["workspace_id", "shift_id"]
            isOneToOne: false
            referencedRelation: "extra_income_shift_totals"
            referencedColumns: ["workspace_id", "shift_id"]
          },
          {
            foreignKeyName: "extra_income_earnings_workspace_id_shift_id_fkey"
            columns: ["workspace_id", "shift_id"]
            isOneToOne: false
            referencedRelation: "extra_income_shifts"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      extra_income_expenses: {
        Row: {
          amount_cents: number
          category: string
          created_at: string
          created_by: string
          description: string
          expense_date: string
          id: string
          notes: string
          payment_method: string
          shift_id: string | null
          updated_at: string
          updated_by: string | null
          vehicle_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          category: string
          created_at?: string
          created_by: string
          description?: string
          expense_date: string
          id?: string
          notes?: string
          payment_method?: string
          shift_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id?: string | null
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          category?: string
          created_at?: string
          created_by?: string
          description?: string
          expense_date?: string
          id?: string
          notes?: string
          payment_method?: string
          shift_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_income_expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_expenses_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_expenses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_expenses_workspace_id_shift_id_fkey"
            columns: ["workspace_id", "shift_id"]
            isOneToOne: false
            referencedRelation: "extra_income_shift_totals"
            referencedColumns: ["workspace_id", "shift_id"]
          },
          {
            foreignKeyName: "extra_income_expenses_workspace_id_shift_id_fkey"
            columns: ["workspace_id", "shift_id"]
            isOneToOne: false
            referencedRelation: "extra_income_shifts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "extra_income_expenses_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "extra_income_vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      extra_income_files: {
        Row: {
          created_at: string
          created_by: string
          expense_id: string | null
          id: string
          mime_type: string
          original_name: string
          shift_id: string | null
          size_bytes: number
          storage_path: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expense_id?: string | null
          id?: string
          mime_type: string
          original_name: string
          shift_id?: string | null
          size_bytes: number
          storage_path: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expense_id?: string | null
          id?: string
          mime_type?: string
          original_name?: string
          shift_id?: string | null
          size_bytes?: number
          storage_path?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_income_files_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_files_workspace_id_expense_id_fkey"
            columns: ["workspace_id", "expense_id"]
            isOneToOne: false
            referencedRelation: "extra_income_expenses"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "extra_income_files_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_files_workspace_id_shift_id_fkey"
            columns: ["workspace_id", "shift_id"]
            isOneToOne: false
            referencedRelation: "extra_income_shift_totals"
            referencedColumns: ["workspace_id", "shift_id"]
          },
          {
            foreignKeyName: "extra_income_files_workspace_id_shift_id_fkey"
            columns: ["workspace_id", "shift_id"]
            isOneToOne: false
            referencedRelation: "extra_income_shifts"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      extra_income_platforms: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_active: boolean
          name: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          is_active?: boolean
          name: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_active?: boolean
          name?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_income_platforms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_platforms_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      extra_income_shifts: {
        Row: {
          created_at: string
          created_by: string
          ended_at: string | null
          hours_worked: number
          id: string
          notes: string
          odometer_end_km: number | null
          odometer_start_km: number | null
          packages_count: number
          paid_km: number
          platform_id: string | null
          service_date: string
          started_at: string | null
          status: string
          stops_count: number
          title: string
          total_km: number
          updated_at: string
          updated_by: string | null
          vehicle_cost_per_km_snapshot_cents: number
          vehicle_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          ended_at?: string | null
          hours_worked?: number
          id?: string
          notes?: string
          odometer_end_km?: number | null
          odometer_start_km?: number | null
          packages_count?: number
          paid_km?: number
          platform_id?: string | null
          service_date: string
          started_at?: string | null
          status?: string
          stops_count?: number
          title?: string
          total_km?: number
          updated_at?: string
          updated_by?: string | null
          vehicle_cost_per_km_snapshot_cents?: number
          vehicle_id?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          ended_at?: string | null
          hours_worked?: number
          id?: string
          notes?: string
          odometer_end_km?: number | null
          odometer_start_km?: number | null
          packages_count?: number
          paid_km?: number
          platform_id?: string | null
          service_date?: string
          started_at?: string | null
          status?: string
          stops_count?: number
          title?: string
          total_km?: number
          updated_at?: string
          updated_by?: string | null
          vehicle_cost_per_km_snapshot_cents?: number
          vehicle_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_income_shifts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_shifts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_shifts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_shifts_workspace_id_platform_id_fkey"
            columns: ["workspace_id", "platform_id"]
            isOneToOne: false
            referencedRelation: "extra_income_platforms"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "extra_income_shifts_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "extra_income_vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      extra_income_vehicle_cost_items: {
        Row: {
          amount_cents: number
          annual_amount_cents: number | null
          cost_type: string
          created_at: string
          created_by: string
          id: string
          interval_km: number | null
          is_active: boolean
          name: string
          notes: string
          updated_at: string
          updated_by: string | null
          vehicle_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          annual_amount_cents?: number | null
          cost_type: string
          created_at?: string
          created_by: string
          id?: string
          interval_km?: number | null
          is_active?: boolean
          name: string
          notes?: string
          updated_at?: string
          updated_by?: string | null
          vehicle_id: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          annual_amount_cents?: number | null
          cost_type?: string
          created_at?: string
          created_by?: string
          id?: string
          interval_km?: number | null
          is_active?: boolean
          name?: string
          notes?: string
          updated_at?: string
          updated_by?: string | null
          vehicle_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_income_vehicle_cost_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_vehicle_cost_items_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_vehicle_cost_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_vehicle_cost_items_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "extra_income_vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      extra_income_vehicles: {
        Row: {
          acquisition_value_cents: number
          annual_estimated_km: number
          brand: string
          created_at: string
          created_by: string
          fuel_consumption_km_per_unit: number | null
          fuel_unit_price_cents: number | null
          id: string
          is_active: boolean
          model: string
          model_year: number | null
          name: string
          notes: string
          plate: string
          projected_lifetime_km: number
          residual_value_cents: number
          updated_at: string
          updated_by: string | null
          vehicle_type: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          acquisition_value_cents?: number
          annual_estimated_km?: number
          brand?: string
          created_at?: string
          created_by: string
          fuel_consumption_km_per_unit?: number | null
          fuel_unit_price_cents?: number | null
          id?: string
          is_active?: boolean
          model?: string
          model_year?: number | null
          name: string
          notes?: string
          plate?: string
          projected_lifetime_km?: number
          residual_value_cents?: number
          updated_at?: string
          updated_by?: string | null
          vehicle_type?: string
          workspace_id: string
        }
        Update: {
          acquisition_value_cents?: number
          annual_estimated_km?: number
          brand?: string
          created_at?: string
          created_by?: string
          fuel_consumption_km_per_unit?: number | null
          fuel_unit_price_cents?: number | null
          id?: string
          is_active?: boolean
          model?: string
          model_year?: number | null
          name?: string
          notes?: string
          plate?: string
          projected_lifetime_km?: number
          residual_value_cents?: number
          updated_at?: string
          updated_by?: string | null
          vehicle_type?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_income_vehicles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_vehicles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_vehicles_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_account_snapshots: {
        Row: {
          account_id: string
          available_cents: number | null
          balance_cents: number
          captured_at: string
          created_by: string | null
          credit_limit_cents: number | null
          id: string
          provider_account_id: string | null
          snapshot_source: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          available_cents?: number | null
          balance_cents: number
          captured_at?: string
          created_by?: string | null
          credit_limit_cents?: number | null
          id?: string
          provider_account_id?: string | null
          snapshot_source: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          available_cents?: number | null
          balance_cents?: number
          captured_at?: string
          created_by?: string | null
          credit_limit_cents?: number | null
          id?: string
          provider_account_id?: string | null
          snapshot_source?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_account_snapshots_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_account_snapshots_provider_account_fk"
            columns: ["workspace_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "finance_provider_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_account_snapshots_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: false
            referencedRelation: "finance_account_balances"
            referencedColumns: ["workspace_id", "account_id"]
          },
          {
            foreignKeyName: "finance_account_snapshots_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: false
            referencedRelation: "finance_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_account_snapshots_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_accounts: {
        Row: {
          account_kind: string
          created_at: string
          created_by: string
          currency_code: string
          id: string
          institution: string
          is_active: boolean
          name: string
          notes: string
          number_masked: string
          opening_balance_cents: number
          opening_balance_date: string | null
          origin: string
          provider_account_key: string | null
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_kind: string
          created_at?: string
          created_by: string
          currency_code?: string
          id?: string
          institution?: string
          is_active?: boolean
          name: string
          notes?: string
          number_masked?: string
          opening_balance_cents?: number
          opening_balance_date?: string | null
          origin?: string
          provider_account_key?: string | null
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          account_kind?: string
          created_at?: string
          created_by?: string
          currency_code?: string
          id?: string
          institution?: string
          is_active?: boolean
          name?: string
          notes?: string
          number_masked?: string
          opening_balance_cents?: number
          opening_balance_date?: string | null
          origin?: string
          provider_account_key?: string | null
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_accounts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_card_installments: {
        Row: {
          amount_cents: number
          card_id: string
          created_at: string
          due_on: string
          id: string
          installment_number: number
          invoice_id: string | null
          origin: string
          period: string
          provider_transaction_id: string | null
          purchase_id: string | null
          status: string
          total_installments: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          card_id: string
          created_at?: string
          due_on: string
          id?: string
          installment_number: number
          invoice_id?: string | null
          origin: string
          period: string
          provider_transaction_id?: string | null
          purchase_id?: string | null
          status?: string
          total_installments: number
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          card_id?: string
          created_at?: string
          due_on?: string
          id?: string
          installment_number?: number
          invoice_id?: string | null
          origin?: string
          period?: string
          provider_transaction_id?: string | null
          purchase_id?: string | null
          status?: string
          total_installments?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_card_installments_invoice_fk"
            columns: ["workspace_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "finance_card_invoices"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_installments_workspace_id_card_id_fkey"
            columns: ["workspace_id", "card_id"]
            isOneToOne: false
            referencedRelation: "finance_cards"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_installments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_installments_workspace_id_provider_transactio_fkey"
            columns: ["workspace_id", "provider_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_provider_transactions"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_installments_workspace_id_purchase_id_fkey"
            columns: ["workspace_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "finance_card_purchases"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_card_invoice_payments: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string
          id: string
          invoice_id: string
          movement_id: string
          paid_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          created_by: string
          id?: string
          invoice_id: string
          movement_id: string
          paid_at: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string
          id?: string
          invoice_id?: string
          movement_id?: string
          paid_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_card_invoice_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_invoice_payments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_invoice_payments_workspace_id_invoice_id_fkey"
            columns: ["workspace_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "finance_card_invoices"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_invoice_payments_workspace_id_movement_id_fkey"
            columns: ["workspace_id", "movement_id"]
            isOneToOne: false
            referencedRelation: "finance_movements"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_card_invoices: {
        Row: {
          captured_at: string | null
          card_id: string
          closing_on: string | null
          created_at: string
          created_by: string
          due_on: string
          id: string
          notes: string
          origin: string
          period: string
          provider_bill_id: string | null
          status: string
          total_cents: number
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          captured_at?: string | null
          card_id: string
          closing_on?: string | null
          created_at?: string
          created_by: string
          due_on: string
          id?: string
          notes?: string
          origin: string
          period: string
          provider_bill_id?: string | null
          status?: string
          total_cents: number
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          captured_at?: string | null
          card_id?: string
          closing_on?: string | null
          created_at?: string
          created_by?: string
          due_on?: string
          id?: string
          notes?: string
          origin?: string
          period?: string
          provider_bill_id?: string | null
          status?: string
          total_cents?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_card_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_invoices_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_invoices_workspace_id_card_id_fkey"
            columns: ["workspace_id", "card_id"]
            isOneToOne: false
            referencedRelation: "finance_cards"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_invoices_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_card_liability_links: {
        Row: {
          card_id: string
          created_at: string
          created_by: string
          id: string
          linked_cents: number
          obligation_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          created_at?: string
          created_by: string
          id?: string
          linked_cents: number
          obligation_id: string
          workspace_id: string
        }
        Update: {
          card_id?: string
          created_at?: string
          created_by?: string
          id?: string
          linked_cents?: number
          obligation_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_card_liability_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_liability_links_workspace_id_card_id_fkey"
            columns: ["workspace_id", "card_id"]
            isOneToOne: false
            referencedRelation: "finance_cards"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_liability_links_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_liability_links_workspace_id_obligation_id_fkey"
            columns: ["workspace_id", "obligation_id"]
            isOneToOne: true
            referencedRelation: "finance_obligation_balances"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_liability_links_workspace_id_obligation_id_fkey"
            columns: ["workspace_id", "obligation_id"]
            isOneToOne: true
            referencedRelation: "finance_obligations"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_card_purchases: {
        Row: {
          card_id: string
          created_at: string
          created_by: string
          description: string
          id: string
          installment_count: number
          merchant_name: string
          movement_id: string | null
          origin: string
          provider_transaction_id: string | null
          purchase_on: string
          status: string
          total_cents: number
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          created_at?: string
          created_by: string
          description: string
          id?: string
          installment_count?: number
          merchant_name?: string
          movement_id?: string | null
          origin?: string
          provider_transaction_id?: string | null
          purchase_on: string
          status?: string
          total_cents: number
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          card_id?: string
          created_at?: string
          created_by?: string
          description?: string
          id?: string
          installment_count?: number
          merchant_name?: string
          movement_id?: string | null
          origin?: string
          provider_transaction_id?: string | null
          purchase_on?: string
          status?: string
          total_cents?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_card_purchases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_purchases_movement_fk"
            columns: ["workspace_id", "movement_id"]
            isOneToOne: false
            referencedRelation: "finance_movements"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_purchases_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_purchases_workspace_id_card_id_fkey"
            columns: ["workspace_id", "card_id"]
            isOneToOne: false
            referencedRelation: "finance_cards"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_card_purchases_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_card_purchases_workspace_id_provider_transaction_i_fkey"
            columns: ["workspace_id", "provider_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_provider_transactions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_cards: {
        Row: {
          account_id: string
          brand: string
          card_kind: string
          closing_day: number | null
          created_at: string
          created_by: string
          credit_limit_cents: number
          due_day: number | null
          holder_name: string
          id: string
          is_active: boolean
          last_four: string
          payment_account_id: string | null
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          brand?: string
          card_kind?: string
          closing_day?: number | null
          created_at?: string
          created_by: string
          credit_limit_cents?: number
          due_day?: number | null
          holder_name?: string
          id?: string
          is_active?: boolean
          last_four?: string
          payment_account_id?: string | null
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          account_id?: string
          brand?: string
          card_kind?: string
          closing_day?: number | null
          created_at?: string
          created_by?: string
          credit_limit_cents?: number
          due_day?: number | null
          holder_name?: string
          id?: string
          is_active?: boolean
          last_four?: string
          payment_account_id?: string | null
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_cards_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_cards_payment_account_fk"
            columns: ["workspace_id", "payment_account_id"]
            isOneToOne: false
            referencedRelation: "finance_account_balances"
            referencedColumns: ["workspace_id", "account_id"]
          },
          {
            foreignKeyName: "finance_cards_payment_account_fk"
            columns: ["workspace_id", "payment_account_id"]
            isOneToOne: false
            referencedRelation: "finance_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_cards_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_cards_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: true
            referencedRelation: "finance_account_balances"
            referencedColumns: ["workspace_id", "account_id"]
          },
          {
            foreignKeyName: "finance_cards_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: true
            referencedRelation: "finance_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_cards_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_categories: {
        Row: {
          archived_at: string | null
          category_kind: string
          color: string
          created_at: string
          created_by: string
          id: string
          name: string
          parent_id: string | null
          position: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category_kind: string
          color?: string
          created_at?: string
          created_by: string
          id?: string
          name: string
          parent_id?: string | null
          position?: number
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          category_kind?: string
          color?: string
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          parent_id?: string | null
          position?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_categories_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_categories_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_categories_workspace_id_parent_id_fkey"
            columns: ["workspace_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "finance_categories"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_expense_sources: {
        Row: {
          category_id: string
          contact_id: string | null
          created_at: string
          created_by: string
          details: NonNullable<Json>
          expected_cents: number
          first_due_on: string | null
          id: string
          is_active: boolean
          recurrence: string
          recurring: boolean
          request_id: string | null
          source_kind: string
          title: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          contact_id?: string | null
          created_at?: string
          created_by: string
          details?: NonNullable<Json>
          expected_cents?: number
          first_due_on?: string | null
          id?: string
          is_active?: boolean
          recurrence?: string
          recurring?: boolean
          request_id?: string | null
          source_kind: string
          title: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          category_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string
          details?: NonNullable<Json>
          expected_cents?: number
          first_due_on?: string | null
          id?: string
          is_active?: boolean
          recurrence?: string
          recurring?: boolean
          request_id?: string | null
          source_kind?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_expense_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_expense_sources_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_expense_sources_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "finance_categories"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_expense_sources_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_expense_sources_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_files: {
        Row: {
          byte_size: number
          contract_id: string | null
          created_at: string
          created_by: string
          file_name: string
          id: string
          mime_type: string
          receivable_id: string | null
          storage_path: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          byte_size: number
          contract_id?: string | null
          created_at?: string
          created_by: string
          file_name: string
          id?: string
          mime_type: string
          receivable_id?: string | null
          storage_path: string
          workspace_id: string
        }
        Update: {
          byte_size?: number
          contract_id?: string | null
          created_at?: string
          created_by?: string
          file_name?: string
          id?: string
          mime_type?: string
          receivable_id?: string | null
          storage_path?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_files_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_files_workspace_id_contract_id_fkey"
            columns: ["workspace_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "finance_sales_contracts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_files_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_files_workspace_id_receivable_id_fkey"
            columns: ["workspace_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "finance_receivable_balances"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_files_workspace_id_receivable_id_fkey"
            columns: ["workspace_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "finance_receivables"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_loan_events: {
        Row: {
          created_at: string
          created_by: string
          event_type: string
          fees_cents: number
          id: string
          installment_id: string | null
          interest_cents: number
          loan_id: string
          movement_id: string
          notes: string
          occurred_at: string
          principal_cents: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          event_type: string
          fees_cents?: number
          id?: string
          installment_id?: string | null
          interest_cents?: number
          loan_id: string
          movement_id: string
          notes?: string
          occurred_at: string
          principal_cents?: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          event_type?: string
          fees_cents?: number
          id?: string
          installment_id?: string | null
          interest_cents?: number
          loan_id?: string
          movement_id?: string
          notes?: string
          occurred_at?: string
          principal_cents?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_loan_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_loan_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_loan_events_workspace_id_installment_id_fkey"
            columns: ["workspace_id", "installment_id"]
            isOneToOne: false
            referencedRelation: "finance_loan_installment_balances"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_loan_events_workspace_id_installment_id_fkey"
            columns: ["workspace_id", "installment_id"]
            isOneToOne: false
            referencedRelation: "finance_loan_installments"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_loan_events_workspace_id_loan_id_fkey"
            columns: ["workspace_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "finance_loans"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_loan_events_workspace_id_movement_id_fkey"
            columns: ["workspace_id", "movement_id"]
            isOneToOne: false
            referencedRelation: "finance_movements"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_loan_installments: {
        Row: {
          created_at: string
          due_on: string
          fees_cents: number
          id: string
          interest_cents: number
          loan_id: string
          number: number
          principal_cents: number
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          due_on: string
          fees_cents?: number
          id?: string
          interest_cents?: number
          loan_id: string
          number: number
          principal_cents?: number
          status?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          due_on?: string
          fees_cents?: number
          id?: string
          interest_cents?: number
          loan_id?: string
          number?: number
          principal_cents?: number
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_loan_installments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_loan_installments_workspace_id_loan_id_fkey"
            columns: ["workspace_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "finance_loans"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_loans: {
        Row: {
          contact_id: string | null
          contract_date: string | null
          correction_index: string
          counterparty_name: string
          created_at: string
          created_by: string
          direction: string
          first_due_on: string | null
          id: string
          installment_count: number
          interest_percent: number
          notes: string
          principal_cents: number
          request_id: string | null
          status: string
          terms: NonNullable<Json>
          title: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id?: string | null
          contract_date?: string | null
          correction_index?: string
          counterparty_name: string
          created_at?: string
          created_by: string
          direction: string
          first_due_on?: string | null
          id?: string
          installment_count?: number
          interest_percent?: number
          notes?: string
          principal_cents: number
          request_id?: string | null
          status?: string
          terms?: NonNullable<Json>
          title: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          contact_id?: string | null
          contract_date?: string | null
          correction_index?: string
          counterparty_name?: string
          created_at?: string
          created_by?: string
          direction?: string
          first_due_on?: string | null
          id?: string
          installment_count?: number
          interest_percent?: number
          notes?: string
          principal_cents?: number
          request_id?: string | null
          status?: string
          terms?: NonNullable<Json>
          title?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_loans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_loans_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_loans_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_loans_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_movement_allocations: {
        Row: {
          amount_cents: number
          category_id: string
          created_at: string
          id: string
          movement_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          category_id: string
          created_at?: string
          id?: string
          movement_id: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          category_id?: string
          created_at?: string
          id?: string
          movement_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_movement_allocations_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "finance_categories"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_movement_allocations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_movement_allocations_workspace_id_movement_id_fkey"
            columns: ["workspace_id", "movement_id"]
            isOneToOne: false
            referencedRelation: "finance_movements"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_movements: {
        Row: {
          amount_cents: number
          category_id: string | null
          created_at: string
          created_by: string
          currency_code: string
          description: string
          destination_account_id: string | null
          destination_contact_id: string | null
          destination_label: string
          due_on: string | null
          id: string
          idempotency_key: string | null
          movement_type: string
          notes: string
          occurred_at: string
          settled_at: string | null
          source_account_id: string | null
          source_contact_id: string | null
          source_entity_id: string | null
          source_label: string
          source_module: string
          status: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          category_id?: string | null
          created_at?: string
          created_by: string
          currency_code?: string
          description?: string
          destination_account_id?: string | null
          destination_contact_id?: string | null
          destination_label?: string
          due_on?: string | null
          id?: string
          idempotency_key?: string | null
          movement_type: string
          notes?: string
          occurred_at: string
          settled_at?: string | null
          source_account_id?: string | null
          source_contact_id?: string | null
          source_entity_id?: string | null
          source_label?: string
          source_module?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          category_id?: string | null
          created_at?: string
          created_by?: string
          currency_code?: string
          description?: string
          destination_account_id?: string | null
          destination_contact_id?: string | null
          destination_label?: string
          due_on?: string | null
          id?: string
          idempotency_key?: string | null
          movement_type?: string
          notes?: string
          occurred_at?: string
          settled_at?: string | null
          source_account_id?: string | null
          source_contact_id?: string | null
          source_entity_id?: string | null
          source_label?: string
          source_module?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_movements_destination_contact_fk"
            columns: ["workspace_id", "destination_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_movements_source_contact_fk"
            columns: ["workspace_id", "source_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_movements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_movements_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "finance_categories"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_movements_workspace_id_destination_account_id_fkey"
            columns: ["workspace_id", "destination_account_id"]
            isOneToOne: false
            referencedRelation: "finance_account_balances"
            referencedColumns: ["workspace_id", "account_id"]
          },
          {
            foreignKeyName: "finance_movements_workspace_id_destination_account_id_fkey"
            columns: ["workspace_id", "destination_account_id"]
            isOneToOne: false
            referencedRelation: "finance_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_movements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_movements_workspace_id_source_account_id_fkey"
            columns: ["workspace_id", "source_account_id"]
            isOneToOne: false
            referencedRelation: "finance_account_balances"
            referencedColumns: ["workspace_id", "account_id"]
          },
          {
            foreignKeyName: "finance_movements_workspace_id_source_account_id_fkey"
            columns: ["workspace_id", "source_account_id"]
            isOneToOne: false
            referencedRelation: "finance_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_obligations: {
        Row: {
          category_id: string
          contact_id: string | null
          created_at: string
          created_by: string
          due_on: string
          expected_cents: number
          id: string
          notes: string
          source_id: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          contact_id?: string | null
          created_at?: string
          created_by: string
          due_on: string
          expected_cents: number
          id?: string
          notes?: string
          source_id?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          category_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string
          due_on?: string
          expected_cents?: number
          id?: string
          notes?: string
          source_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_obligations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_obligations_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_obligations_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "finance_categories"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_obligations_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_obligations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_obligations_workspace_id_source_id_fkey"
            columns: ["workspace_id", "source_id"]
            isOneToOne: false
            referencedRelation: "finance_expense_sources"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_payment_events: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string
          id: string
          movement_id: string
          notes: string
          obligation_id: string
          paid_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          created_by: string
          id?: string
          movement_id: string
          notes?: string
          obligation_id: string
          paid_at: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string
          id?: string
          movement_id?: string
          notes?: string
          obligation_id?: string
          paid_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_payment_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_payment_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_payment_events_workspace_id_movement_id_fkey"
            columns: ["workspace_id", "movement_id"]
            isOneToOne: false
            referencedRelation: "finance_movements"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_payment_events_workspace_id_obligation_id_fkey"
            columns: ["workspace_id", "obligation_id"]
            isOneToOne: false
            referencedRelation: "finance_obligation_balances"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_payment_events_workspace_id_obligation_id_fkey"
            columns: ["workspace_id", "obligation_id"]
            isOneToOne: false
            referencedRelation: "finance_obligations"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_provider_accounts: {
        Row: {
          account_id: string
          created_at: string
          external_account_id: string
          external_name: string
          external_type: string
          id: string
          last_sync_at: string | null
          provider_item_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          external_account_id: string
          external_name?: string
          external_type?: string
          id?: string
          last_sync_at?: string | null
          provider_item_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          external_account_id?: string
          external_name?: string
          external_type?: string
          id?: string
          last_sync_at?: string | null
          provider_item_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_provider_accounts_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: false
            referencedRelation: "finance_account_balances"
            referencedColumns: ["workspace_id", "account_id"]
          },
          {
            foreignKeyName: "finance_provider_accounts_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: false
            referencedRelation: "finance_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_provider_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_provider_accounts_workspace_id_provider_item_id_fkey"
            columns: ["workspace_id", "provider_item_id"]
            isOneToOne: false
            referencedRelation: "finance_provider_items"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_provider_credentials: {
        Row: {
          client_id: string
          client_secret: string
          connection_slot: string
          created_by: string
          id: string
          provider: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_secret: string
          connection_slot?: string
          created_by: string
          id?: string
          provider: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          client_id?: string
          client_secret?: string
          connection_slot?: string
          created_by?: string
          id?: string
          provider?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_provider_credentials_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_provider_credentials_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_provider_items: {
        Row: {
          connected_at: string
          connection_name: string
          connection_slot: string
          created_at: string
          created_by: string
          external_item_id: string
          id: string
          last_error: string
          last_sync_at: string | null
          provider: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string
          connection_name?: string
          connection_slot?: string
          created_at?: string
          created_by: string
          external_item_id: string
          id?: string
          last_error?: string
          last_sync_at?: string | null
          provider: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          connected_at?: string
          connection_name?: string
          connection_slot?: string
          created_at?: string
          created_by?: string
          external_item_id?: string
          id?: string
          last_error?: string
          last_sync_at?: string | null
          provider?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_provider_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_provider_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_provider_transactions: {
        Row: {
          amount_cents: number
          bill_external_id: string | null
          bill_forecast_period: string | null
          captured_at: string
          category_name: string
          currency_code: string
          description: string
          direction: string
          external_transaction_id: string
          id: string
          installment_number: number | null
          merchant_name: string
          metadata: NonNullable<Json>
          provider_account_id: string
          provider_status: string
          total_installments: number | null
          transaction_date: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          bill_external_id?: string | null
          bill_forecast_period?: string | null
          captured_at?: string
          category_name?: string
          currency_code?: string
          description?: string
          direction: string
          external_transaction_id: string
          id?: string
          installment_number?: number | null
          merchant_name?: string
          metadata?: NonNullable<Json>
          provider_account_id: string
          provider_status?: string
          total_installments?: number | null
          transaction_date: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          bill_external_id?: string | null
          bill_forecast_period?: string | null
          captured_at?: string
          category_name?: string
          currency_code?: string
          description?: string
          direction?: string
          external_transaction_id?: string
          id?: string
          installment_number?: number | null
          merchant_name?: string
          metadata?: NonNullable<Json>
          provider_account_id?: string
          provider_status?: string
          total_installments?: number | null
          transaction_date?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_provider_transactions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_provider_transactions_workspace_id_provider_accoun_fkey"
            columns: ["workspace_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "finance_provider_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_receipt_events: {
        Row: {
          amount_cents: number
          correction_cents: number
          created_at: string
          created_by: string
          fine_cents: number
          id: string
          interest_cents: number
          movement_id: string
          notes: string
          principal_cents: number
          reason: string
          receivable_id: string
          received_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          correction_cents?: number
          created_at?: string
          created_by: string
          fine_cents?: number
          id?: string
          interest_cents?: number
          movement_id: string
          notes?: string
          principal_cents?: number
          reason?: string
          receivable_id: string
          received_at: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          correction_cents?: number
          created_at?: string
          created_by?: string
          fine_cents?: number
          id?: string
          interest_cents?: number
          movement_id?: string
          notes?: string
          principal_cents?: number
          reason?: string
          receivable_id?: string
          received_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_receipt_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_receipt_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_receipt_events_workspace_id_movement_id_fkey"
            columns: ["workspace_id", "movement_id"]
            isOneToOne: false
            referencedRelation: "finance_movements"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_receipt_events_workspace_id_receivable_id_fkey"
            columns: ["workspace_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "finance_receivable_balances"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_receipt_events_workspace_id_receivable_id_fkey"
            columns: ["workspace_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "finance_receivables"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_receivable_adjustments: {
        Row: {
          adjustment: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          reason: string
          receivable_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          adjustment: NonNullable<Json>
          created_at?: string
          created_by: string
          id?: string
          reason?: string
          receivable_id: string
          workspace_id: string
        }
        Update: {
          adjustment?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          reason?: string
          receivable_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_receivable_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_receivable_adjustments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_receivable_adjustments_workspace_id_receivable_id_fkey"
            columns: ["workspace_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "finance_receivable_balances"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_receivable_adjustments_workspace_id_receivable_id_fkey"
            columns: ["workspace_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "finance_receivables"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_receivables: {
        Row: {
          adjustment: NonNullable<Json>
          category_id: string
          contact_id: string | null
          contract_id: string | null
          created_at: string
          created_by: string
          due_on: string
          expected_cents: number
          id: string
          installment_number: number | null
          notes: string
          source_id: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          waived_principal_cents: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          adjustment?: NonNullable<Json>
          category_id: string
          contact_id?: string | null
          contract_id?: string | null
          created_at?: string
          created_by: string
          due_on: string
          expected_cents: number
          id?: string
          installment_number?: number | null
          notes?: string
          source_id?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          waived_principal_cents?: number
          workspace_id: string
        }
        Update: {
          adjustment?: NonNullable<Json>
          category_id?: string
          contact_id?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string
          due_on?: string
          expected_cents?: number
          id?: string
          installment_number?: number | null
          notes?: string
          source_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          waived_principal_cents?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_receivables_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_receivables_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_receivables_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "finance_categories"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_receivables_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_receivables_workspace_id_contract_id_fkey"
            columns: ["workspace_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "finance_sales_contracts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_receivables_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_receivables_workspace_id_source_id_fkey"
            columns: ["workspace_id", "source_id"]
            isOneToOne: false
            referencedRelation: "finance_revenue_sources"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_reconciliations: {
        Row: {
          allocated_cents: number
          id: string
          matched_at: string
          matched_by: string
          movement_id: string
          notes: string
          provider_transaction_id: string
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allocated_cents: number
          id?: string
          matched_at?: string
          matched_by: string
          movement_id: string
          notes?: string
          provider_transaction_id: string
          status?: string
          workspace_id: string
        }
        Update: {
          allocated_cents?: number
          id?: string
          matched_at?: string
          matched_by?: string
          movement_id?: string
          notes?: string
          provider_transaction_id?: string
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_reconciliations_matched_by_fkey"
            columns: ["matched_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_reconciliations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_reconciliations_workspace_id_movement_id_fkey"
            columns: ["workspace_id", "movement_id"]
            isOneToOne: false
            referencedRelation: "finance_movements"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_reconciliations_workspace_id_provider_transaction__fkey"
            columns: ["workspace_id", "provider_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_provider_transactions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_revenue_sources: {
        Row: {
          category_id: string
          contact_id: string | null
          created_at: string
          created_by: string
          details: NonNullable<Json>
          expected_cents: number
          first_due_on: string | null
          id: string
          is_active: boolean
          recurrence: string
          recurring: boolean
          request_id: string | null
          source_kind: string
          title: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          contact_id?: string | null
          created_at?: string
          created_by: string
          details?: NonNullable<Json>
          expected_cents?: number
          first_due_on?: string | null
          id?: string
          is_active?: boolean
          recurrence?: string
          recurring?: boolean
          request_id?: string | null
          source_kind: string
          title: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          category_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string
          details?: NonNullable<Json>
          expected_cents?: number
          first_due_on?: string | null
          id?: string
          is_active?: boolean
          recurrence?: string
          recurring?: boolean
          request_id?: string | null
          source_kind?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_revenue_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_revenue_sources_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_revenue_sources_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "finance_categories"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_revenue_sources_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_revenue_sources_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_sales_contracts: {
        Row: {
          address: string
          buyer_cpf: string
          buyer_document: string
          buyer_name: string
          buyer_rg: string
          city: string
          contact_id: string | null
          correction_index: string
          created_at: string
          created_by: string
          down_payment_cents: number
          email: string
          fine_percent: number
          first_due_on: string | null
          id: string
          installment_amount_cents: number | null
          installment_count: number
          installment_plan_mode: string
          interest_percent: number
          notes: string
          phone: string
          postal_code: string
          remainder_at: string | null
          request_id: string | null
          signed_on: string | null
          state: string
          status: string
          terms: NonNullable<Json>
          title: string
          total_cents: number
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          buyer_cpf?: string
          buyer_document?: string
          buyer_name: string
          buyer_rg?: string
          city?: string
          contact_id?: string | null
          correction_index?: string
          created_at?: string
          created_by: string
          down_payment_cents?: number
          email?: string
          fine_percent?: number
          first_due_on?: string | null
          id?: string
          installment_amount_cents?: number | null
          installment_count?: number
          installment_plan_mode?: string
          interest_percent?: number
          notes?: string
          phone?: string
          postal_code?: string
          remainder_at?: string | null
          request_id?: string | null
          signed_on?: string | null
          state?: string
          status?: string
          terms?: NonNullable<Json>
          title: string
          total_cents: number
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          address?: string
          buyer_cpf?: string
          buyer_document?: string
          buyer_name?: string
          buyer_rg?: string
          city?: string
          contact_id?: string | null
          correction_index?: string
          created_at?: string
          created_by?: string
          down_payment_cents?: number
          email?: string
          fine_percent?: number
          first_due_on?: string | null
          id?: string
          installment_amount_cents?: number | null
          installment_count?: number
          installment_plan_mode?: string
          interest_percent?: number
          notes?: string
          phone?: string
          postal_code?: string
          remainder_at?: string | null
          request_id?: string | null
          signed_on?: string | null
          state?: string
          status?: string
          terms?: NonNullable<Json>
          title?: string
          total_cents?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_sales_contracts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_sales_contracts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_sales_contracts_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "finance_sales_contracts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          description: string
          key: string
        }
        ComputedFields: never
        Insert: {
          description?: string
          key: string
        }
        Update: {
          description?: string
          key?: string
        }
        Relationships: []
      }
      planning_benefit_categories: {
        Row: {
          benefit_id: string
          category_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          benefit_id: string
          category_id: string
          workspace_id: string
        }
        Update: {
          benefit_id?: string
          category_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_benefit_categories_workspace_id_benefit_id_fkey"
            columns: ["workspace_id", "benefit_id"]
            isOneToOne: false
            referencedRelation: "planning_benefits"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "planning_benefit_categories_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "planning_categories"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      planning_benefit_movements: {
        Row: {
          actual_cents: number | null
          actual_period: string | null
          benefit_id: string
          category_id: string | null
          created_at: string
          created_by: string
          id: string
          movement_type: string
          note: string
          period: string
          planned_cents: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actual_cents?: number | null
          actual_period?: string | null
          benefit_id: string
          category_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          movement_type: string
          note?: string
          period: string
          planned_cents?: number
          workspace_id: string
        }
        Update: {
          actual_cents?: number | null
          actual_period?: string | null
          benefit_id?: string
          category_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          movement_type?: string
          note?: string
          period?: string
          planned_cents?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_benefit_movements_workspace_id_benefit_id_fkey"
            columns: ["workspace_id", "benefit_id"]
            isOneToOne: false
            referencedRelation: "planning_benefits"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "planning_benefit_movements_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "planning_categories"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      planning_benefits: {
        Row: {
          active: boolean
          benefit_type: string
          created_at: string
          created_by: string
          id: string
          name: string
          opening_balance_cents: number
          provider: string
          updated_at: string
          valid_through: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          benefit_type?: string
          created_at?: string
          created_by: string
          id?: string
          name: string
          opening_balance_cents?: number
          provider?: string
          updated_at?: string
          valid_through?: string | null
          workspace_id: string
        }
        Update: {
          active?: boolean
          benefit_type?: string
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          opening_balance_cents?: number
          provider?: string
          updated_at?: string
          valid_through?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_benefits_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      planning_categories: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string
          id: string
          name: string
          position: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          name: string
          position?: number
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          position?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_categories_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      planning_credit_uses: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string
          id: string
          note: string
          period: string
          purpose: string
          source: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          created_by: string
          id?: string
          note?: string
          period: string
          purpose: string
          source: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string
          id?: string
          note?: string
          period?: string
          purpose?: string
          source?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_credit_uses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      planning_forecasts: {
        Row: {
          actual_cents: number | null
          actual_period: string | null
          category_id: string
          created_at: string
          created_by: string
          id: string
          note: string
          period: string
          planned_cents: number
          status: string
          subcategory_id: string | null
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actual_cents?: number | null
          actual_period?: string | null
          category_id: string
          created_at?: string
          created_by: string
          id?: string
          note?: string
          period: string
          planned_cents?: number
          status?: string
          subcategory_id?: string | null
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actual_cents?: number | null
          actual_period?: string | null
          category_id?: string
          created_at?: string
          created_by?: string
          id?: string
          note?: string
          period?: string
          planned_cents?: number
          status?: string
          subcategory_id?: string | null
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_forecasts_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "planning_categories"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "planning_forecasts_workspace_id_category_id_subcategory_id_fkey"
            columns: ["workspace_id", "category_id", "subcategory_id"]
            isOneToOne: false
            referencedRelation: "planning_subcategories"
            referencedColumns: ["workspace_id", "category_id", "id"]
          },
        ]
      }
      planning_subcategories: {
        Row: {
          archived_at: string | null
          category_id: string
          created_at: string
          created_by: string
          id: string
          name: string
          position: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category_id: string
          created_at?: string
          created_by: string
          id?: string
          name: string
          position?: number
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          category_id?: string
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          position?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_subcategories_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "planning_categories"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          permission_key: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          permission_key: string
          role_id: string
        }
        Update: {
          permission_key?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          description: string
          id: string
          is_system: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          description?: string
          id: string
          is_system?: boolean
          name: string
        }
        Update: {
          description?: string
          id?: string
          is_system?: boolean
          name?: string
        }
        Relationships: []
      }
      workspace_members: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          joined_at: string | null
          role_id: string
          status: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          joined_at?: string | null
          role_id: string
          status?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          joined_at?: string | null
          role_id?: string
          status?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      extra_income_shift_totals: {
        Row: {
          direct_expenses_cents: number | null
          gross_cents: number | null
          hours_worked: number | null
          net_earnings_before_expenses_cents: number | null
          net_per_hour_cents: number | null
          net_per_km_cents: number | null
          net_result_cents: number | null
          paid_cents: number | null
          paid_km: number | null
          platform_discounts_cents: number | null
          platform_id: string | null
          service_date: string | null
          shift_id: string | null
          status: string | null
          total_km: number | null
          vehicle_cost_cents: number | null
          vehicle_cost_per_km_snapshot_cents: number | null
          vehicle_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "extra_income_shifts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_income_shifts_workspace_id_platform_id_fkey"
            columns: ["workspace_id", "platform_id"]
            isOneToOne: false
            referencedRelation: "extra_income_platforms"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "extra_income_shifts_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "extra_income_vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_account_balances: {
        Row: {
          account_id: string | null
          account_kind: string | null
          currency_code: string | null
          last_movement_at: string | null
          ledger_balance_cents: number | null
          name: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "finance_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_card_invoice_projection: {
        Row: {
          card_id: string | null
          due_on: string | null
          installment_count: number | null
          invoice_confirmed: boolean | null
          period: string | null
          projected_cents: number | null
          projection_source: string | null
          status: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      finance_loan_installment_balances: {
        Row: {
          balance_status: string | null
          counterparty_name: string | null
          direction: string | null
          due_on: string | null
          expected_fees_cents: number | null
          expected_interest_cents: number | null
          expected_principal_cents: number | null
          id: string | null
          loan_id: string | null
          loan_title: string | null
          number: number | null
          open_cents: number | null
          open_fees_cents: number | null
          open_interest_cents: number | null
          open_principal_cents: number | null
          paid_fees_cents: number | null
          paid_interest_cents: number | null
          paid_principal_cents: number | null
          status: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "finance_loan_installments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_loan_installments_workspace_id_loan_id_fkey"
            columns: ["workspace_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "finance_loans"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      finance_monthly_commitments: {
        Row: {
          cards_cents: number | null
          loan_repayments_cents: number | null
          obligations_cents: number | null
          period: string | null
          total_commitments_cents: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      finance_monthly_receivables: {
        Row: {
          expected_cents: number | null
          open_cents: number | null
          period: string | null
          receivable_count: number | null
          received_cents: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      finance_obligation_balances: {
        Row: {
          balance_status: string | null
          due_on: string | null
          expected_cents: number | null
          id: string | null
          open_cents: number | null
          paid_cents: number | null
          status: string | null
          title: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "finance_obligations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_receivable_balances: {
        Row: {
          adjustment: Json | null
          balance_status: string | null
          cash_received_cents: number | null
          correction_received_cents: number | null
          due_cents: number | null
          due_on: string | null
          expected_cents: number | null
          fine_received_cents: number | null
          id: string | null
          interest_received_cents: number | null
          last_received_at: string | null
          open_cents: number | null
          open_correction_cents: number | null
          open_fine_cents: number | null
          open_interest_cents: number | null
          open_principal_cents: number | null
          principal_received_cents: number | null
          received_cents: number | null
          status: string | null
          title: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "finance_receivables_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_contract_amendment: {
        Args: {
          p_contract_id: string
          p_description: string
          p_effective_on: string
          p_terms_snapshot?: Json
          p_title: string
          p_value_delta_cents?: number
          p_workspace_id: string
        }
        Returns: {
          amendment_number: number
          id: string
        }[]
      }
      bootstrap_first_owner: {
        Args: { p_user_id: string; p_workspace_name: string }
        Returns: string
      }
      finance_adjust_receivable: {
        Args: {
          p_adjustment: Json
          p_reason?: string
          p_receivable_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_create_account: {
        Args: {
          p_account_kind: string
          p_card?: Json
          p_institution?: string
          p_name: string
          p_opening_balance_cents?: number
          p_opening_balance_date?: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_create_card_purchase: {
        Args: {
          p_card_id: string
          p_category_id: string
          p_description: string
          p_first_due_on: string
          p_installment_count: number
          p_merchant_name: string
          p_purchase_on: string
          p_request_id: string
          p_total_cents: number
          p_workspace_id: string
        }
        Returns: string
      }
      finance_create_expense_source: {
        Args: { p_request_id: string; p_source: Json; p_workspace_id: string }
        Returns: string
      }
      finance_create_loan: {
        Args: {
          p_installments: Json
          p_loan: Json
          p_request_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_create_movement: {
        Args: { p_movement: Json; p_workspace_id: string }
        Returns: string
      }
      finance_create_revenue_source: {
        Args: { p_request_id: string; p_source: Json; p_workspace_id: string }
        Returns: string
      }
      finance_create_sales_contract: {
        Args: {
          p_contract: Json
          p_installments: Json
          p_request_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_edit_receivable_installment: {
        Args: {
          p_due_on: string
          p_expected_cents: number
          p_notes?: string
          p_receivable_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_generate_recurring_schedules: {
        Args: { p_from: string; p_to: string; p_workspace_id: string }
        Returns: number
      }
      finance_reconcile_provider_transaction: {
        Args: {
          p_allocated_cents: number
          p_movement_id: string
          p_provider_transaction_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_record_adjusted_receipt: {
        Args: {
          p_account_id: string
          p_amount_cents: number
          p_notes?: string
          p_reason?: string
          p_receivable_id: string
          p_received_at: string
          p_request_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_record_card_invoice_payment: {
        Args: {
          p_amount_cents: number
          p_invoice_id: string
          p_paid_at: string
          p_request_id: string
          p_source_account_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_record_loan_event: {
        Args: {
          p_account_id: string
          p_amount_cents: number
          p_category_id?: string
          p_event_type: string
          p_fees_cents: number
          p_installment_id: string
          p_interest_cents: number
          p_loan_id: string
          p_occurred_at: string
          p_principal_cents: number
          p_request_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_record_payment: {
        Args: {
          p_account_id: string
          p_amount_cents: number
          p_notes?: string
          p_obligation_id: string
          p_paid_at: string
          p_request_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_record_receipt: {
        Args: {
          p_account_id: string
          p_amount_cents: number
          p_notes?: string
          p_receivable_id: string
          p_received_at: string
          p_request_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_set_sales_contract_status: {
        Args: {
          p_contract_id: string
          p_status: string
          p_workspace_id: string
        }
        Returns: string
      }
      finance_unlink_provider_transaction: {
        Args: { p_reconciliation_id: string; p_workspace_id: string }
        Returns: boolean
      }
      finance_update_revenue_source: {
        Args: { p_source: Json; p_source_id: string; p_workspace_id: string }
        Returns: string
      }
      finance_update_revenue_source_adjustment: {
        Args: {
          p_adjustment: Json
          p_source_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      record_extra_income_payment: {
        Args: {
          p_amount_cents: number
          p_earning_id: string
          p_idempotency_key: string
          p_paid_at: string
          p_payment_reference: string
          p_workspace_id: string
        }
        Returns: {
          amount_cents: number
          created_at: string
          created_by: string
          earning_id: string
          id: string
          idempotency_key: string
          paid_at: string
          payment_reference: string
          workspace_id: string
        }[]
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
