-- Fix for activity tracking functions - INTERVAL syntax issue
-- Run this in Supabase SQL Editor to fix the functions

-- Fixed function for getting recent activities
CREATE OR REPLACE FUNCTION get_recent_activities(
    p_limit INTEGER DEFAULT 10,
    p_resource_type VARCHAR(50) DEFAULT NULL,
    p_action_type VARCHAR(50) DEFAULT NULL,
    p_days_back INTEGER DEFAULT 30
) RETURNS TABLE (
    id INTEGER,
    action_type VARCHAR(50),
    resource_type VARCHAR(50),
    resource_id VARCHAR(100),
    resource_name TEXT,
    description TEXT,
    user_name VARCHAR(255),
    details JSONB,
    created_at TIMESTAMP
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        aa.id, aa.action_type, aa.resource_type, aa.resource_id,
        aa.resource_name, aa.description, aa.user_name, aa.details, aa.created_at
    FROM admin_activities aa
    WHERE
        (p_resource_type IS NULL OR aa.resource_type = p_resource_type)
        AND (p_action_type IS NULL OR aa.action_type = p_action_type)
        AND aa.created_at >= (NOW() - INTERVAL '1 day' * p_days_back)
    ORDER BY aa.created_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- Fixed function for getting activity statistics
CREATE OR REPLACE FUNCTION get_activity_stats(
    p_days_back INTEGER DEFAULT 30
) RETURNS TABLE (
    total_activities BIGINT,
    courses_created BIGINT,
    courses_updated BIGINT,
    programs_created BIGINT,
    programs_updated BIGINT,
    courses_activated BIGINT,
    courses_deactivated BIGINT,
    programs_activated BIGINT,
    programs_deactivated BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        COUNT(*) as total_activities,
        COUNT(*) FILTER (WHERE resource_type = 'course' AND action_type = 'create') as courses_created,
        COUNT(*) FILTER (WHERE resource_type = 'course' AND action_type = 'update') as courses_updated,
        COUNT(*) FILTER (WHERE resource_type = 'program' AND action_type = 'create') as programs_created,
        COUNT(*) FILTER (WHERE resource_type = 'program' AND action_type = 'update') as programs_updated,
        COUNT(*) FILTER (WHERE resource_type = 'course' AND action_type = 'activate') as courses_activated,
        COUNT(*) FILTER (WHERE resource_type = 'course' AND action_type = 'deactivate') as courses_deactivated,
        COUNT(*) FILTER (WHERE resource_type = 'program' AND action_type = 'activate') as programs_activated,
        COUNT(*) FILTER (WHERE resource_type = 'program' AND action_type = 'deactivate') as programs_deactivated
    FROM admin_activities
    WHERE created_at >= (NOW() - INTERVAL '1 day' * p_days_back);
END;
$$ LANGUAGE plpgsql;

-- Function to clean up old activities (older than specified days)
CREATE OR REPLACE FUNCTION cleanup_old_activities(
    p_days_old INTEGER DEFAULT 30
) RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM admin_activities
    WHERE created_at < (NOW() - INTERVAL '1 day' * p_days_old);

    GET DIAGNOSTICS deleted_count = ROW_COUNT;

    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;