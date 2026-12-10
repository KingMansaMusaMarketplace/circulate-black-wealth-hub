GRANT EXECUTE ON FUNCTION public.get_b2b_impact_metrics() TO anon;
SELECT cron.alter_job(job_id := 18, active := false);