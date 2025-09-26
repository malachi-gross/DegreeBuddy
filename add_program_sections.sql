-- Add missing columns to programs table for sections support
ALTER TABLE programs
ADD COLUMN IF NOT EXISTS description TEXT,
ADD COLUMN IF NOT EXISTS total_credit_hours INTEGER,
ADD COLUMN IF NOT EXISTS sections JSONB,
ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;

-- Update any existing programs to have empty sections if null
UPDATE programs SET sections = '[]'::jsonb WHERE sections IS NULL;

-- Show the updated table structure
\d programs;