import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));

  useEffect(() => {
    if (!supabase) return;
    let alive = true;

    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!alive) return;
        setUser(error ? null : data.user);
      })
      .catch(async () => {
        if (!alive || !supabase) return;
        try {
          const { data } = await supabase.auth.getSession();
          if (!alive) return;
          setUser(data.session?.user ?? null);
        } catch {
          if (!alive) return;
          setUser(null);
        }
      })
      .finally(() => {
        if (!alive) return;
        setLoading(false);
      });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return { user, loading };
}
