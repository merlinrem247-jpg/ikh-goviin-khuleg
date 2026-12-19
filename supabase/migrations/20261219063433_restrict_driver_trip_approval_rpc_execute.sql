REVOKE ALL ON FUNCTION public.approve_driver_trip_submission(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_driver_trip_submission(uuid) TO authenticated;
