import { supabase } from "@/integrations/supabase/client";

export async function requestEmailAccessLink(email: string, redirectTo: string) {
  const normalizedEmail = email.trim();
  if (!normalizedEmail) throw new Error("Informe o e-mail da sua conta.");

  const { error } = await supabase.auth.signInWithOtp({
    email: normalizedEmail,
    options: {
      emailRedirectTo: redirectTo,
      shouldCreateUser: false,
    },
  });

  if (error) throw error;
}
