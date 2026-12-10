-- FindIt AI — Supabase Row Level Security (RLS) Policies

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lost_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.found_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.potential_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER;

-- Profiles: users read/update own profile; admins read all
CREATE POLICY "profiles_select_self_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "profiles_update_self" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- Lost Items: owners manage own; public reads sanitized view via API
CREATE POLICY "lost_items_owner_all" ON public.lost_items
  FOR ALL USING (auth.uid() = user_id OR public.is_admin());

-- Found Items: finders manage own; admins access storage hints and private notes
CREATE POLICY "found_items_owner_all" ON public.found_items
  FOR ALL USING (auth.uid() = user_id OR public.is_admin());

-- Potential Matches: visible to involved lost/found owners or admins
CREATE POLICY "matches_participants_select" ON public.potential_matches
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.lost_items l WHERE l.id = lost_item_id AND l.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.found_items f WHERE f.id = found_item_id AND f.user_id = auth.uid())
  );

-- Claims: claimant, finder, or admin
CREATE POLICY "claims_participants_select" ON public.claims
  FOR SELECT USING (
    auth.uid() = claimant_id
    OR public.is_admin()
    OR EXISTS (SELECT 1 FROM public.found_items f WHERE f.id = found_item_id AND f.user_id = auth.uid())
  );

CREATE POLICY "claims_claimant_insert" ON public.claims
  FOR INSERT WITH CHECK (auth.uid() = claimant_id);

-- Verification Questions & Answers: restricted strictly to claimant and admin
CREATE POLICY "vq_claimant_or_admin" ON public.verification_questions
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.claims c WHERE c.id = claim_id AND c.claimant_id = auth.uid())
  );

CREATE POLICY "va_claimant_insert" ON public.verification_answers
  FOR INSERT WITH CHECK (auth.uid() = claimant_id);

CREATE POLICY "va_claimant_or_admin_select" ON public.verification_answers
  FOR SELECT USING (auth.uid() = claimant_id OR public.is_admin());

-- Notifications: strictly private to recipient
CREATE POLICY "notifications_owner_all" ON public.notifications
  FOR ALL USING (auth.uid() = user_id);

-- Recovery Records: claimant, finder, or admin
CREATE POLICY "recovery_participants" ON public.recovery_records
  FOR ALL USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.claims c WHERE c.id = claim_id AND c.claimant_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.found_items f WHERE f.id = found_item_id AND f.user_id = auth.uid())
  );

-- Audit Logs: strictly admin read-only
CREATE POLICY "audit_admin_select" ON public.audit_logs
  FOR SELECT USING (public.is_admin());
