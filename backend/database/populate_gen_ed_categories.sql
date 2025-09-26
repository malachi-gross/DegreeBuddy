-- Populate gen_ed_categories table with all current hardcoded fulfillments
-- Run this in Supabase SQL Editor to populate the database

-- First, update the gen_ed_categories table structure to include category_group and sort_order
ALTER TABLE gen_ed_categories
ADD COLUMN IF NOT EXISTS category_group VARCHAR(50),
ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

-- Create trigger to automatically update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_gen_ed_categories_updated_at ON gen_ed_categories;
CREATE TRIGGER update_gen_ed_categories_updated_at
    BEFORE UPDATE ON gen_ed_categories
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Clear existing data (if any)
DELETE FROM gen_ed_categories;

-- Insert all gen ed categories with proper grouping and ordering
INSERT INTO gen_ed_categories (category_code, category_name, description, category_group, sort_order) VALUES

-- First-Year Foundations (group 1)
('FY-THRIVE', 'First-Year Thriving', 'First-Year Thriving', 'First-Year Foundations', 1),
('FY-DATA', 'First-Year Data', 'First-Year Data', 'First-Year Foundations', 2),
('FY-SEMINAR', 'First-Year Seminar', 'First-Year Seminar', 'First-Year Foundations', 3),
('FY-LAUNCH', 'First-Year Launch', 'First-Year Launch', 'First-Year Foundations', 4),
('FY-WRITING', 'First-Year Writing', 'First-Year Writing', 'First-Year Foundations', 5),
('GLBL-LANG', 'Global Language', 'Global Language', 'First-Year Foundations', 6),

-- Focus Capacities (group 2)
('FC-AESTH', 'Aesthetic and Interpretive Analysis', 'Aesthetic and interpretive analysis', 'Focus Capacities', 11),
('FC-CREATE', 'Creative Expression, Practice, and Production', 'Creative Expression, Practice, and Production', 'Focus Capacities', 12),
('FC-PAST', 'Engagement with the Human Past', 'Engagement with the Human Past', 'Focus Capacities', 13),
('FC-VALUES', 'Ethical and Civic Values', 'Ethical and Civic Values', 'Focus Capacities', 14),
('FC-GLOBAL', 'Global Understanding and Engagement', 'Global Understanding and Engagement', 'Focus Capacities', 15),
('FC-NATSCI', 'Natural Scientific Investigation', 'Natural Scientific Investigation', 'Focus Capacities', 16),
('FC-POWER', 'Power and Society', 'Power and Society', 'Focus Capacities', 17),
('FC-QUANT', 'Quantitative Reasoning', 'Quantitative Reasoning', 'Focus Capacities', 18),
('FC-KNOWING', 'Ways of Knowing', 'Ways of Knowing', 'Focus Capacities', 19),
('FC-LAB', 'Empirical Investigation Lab', 'Empirical Investigation Lab', 'Focus Capacities', 20),

-- Reflection and Integration (group 3)
('RESEARCH', 'Research and Discovery', 'Research and Discovery', 'Reflection and Integration', 31),
('HI-INTERN', 'Internship', 'Internship', 'Reflection and Integration', 32),
('HI-SERVICE', 'Public Service', 'Public Service', 'Reflection and Integration', 33),
('HI-PERFORM', 'Performance Creation or Production', 'Performance Creation or Production', 'Reflection and Integration', 34),
('HI-LEARNTA', 'Undergraduate Learning Assistant', 'Undergraduate Learning Assistant', 'Reflection and Integration', 35),
('HI-GENERAL', 'High-Impact Experience General', 'High-Impact Experience General', 'Reflection and Integration', 36),
('HI-COIL', 'Collaborative Online International Learning', 'Collaborative Online International Learning', 'Reflection and Integration', 37),
('COMMBEYOND', 'Communication Beyond Carolina', 'Communication Beyond Carolina', 'Reflection and Integration', 38),
('INTERDISCI', 'Interdisciplinary', 'Interdisciplinary', 'Reflection and Integration', 39),
('LIFE-FIT', 'Lifetime Fitness', 'Lifetime Fitness', 'Reflection and Integration', 40),

-- Additional Requirements (group 4)
('FAD', 'Foundations of American Democracy', 'Foundations of American Democracy', 'Additional Requirements', 51);

-- Create a view for easier querying of grouped gen ed categories
CREATE OR REPLACE VIEW gen_ed_categories_grouped AS
SELECT
    category_group,
    json_agg(
        json_build_object(
            'id', id,
            'category_code', category_code,
            'category_name', category_name,
            'description', description,
            'credit_hours_required', credit_hours_required,
            'is_active', is_active,
            'sort_order', sort_order
        ) ORDER BY sort_order
    ) as categories
FROM gen_ed_categories
WHERE is_active = true
GROUP BY category_group
ORDER BY MIN(sort_order);

-- Verify the data was inserted correctly
SELECT
    category_group,
    COUNT(*) as category_count,
    string_agg(category_code, ', ' ORDER BY sort_order) as codes
FROM gen_ed_categories
GROUP BY category_group
ORDER BY MIN(sort_order);