import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL || 'https://neynytrsiuqbqfrdmjnu.supabase.co'
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_9GrRZtLMEKgCMBtlBRPftA_kHMoTkuT'

export const supabase = createClient(url, key)
