import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply({ error: "Серверийн тохиргоо дутуу байна." }, 500);

  const header = req.headers.get("Authorization");
  if (!header?.startsWith("Bearer ")) return reply({ error: "Нэвтрэх эрх шаардлагатай." }, 401);
  const token = header.slice(7);
  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user) return reply({ error: "Нэвтрэх эрх хүчингүй байна." }, 401);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: adminProfile, error: adminProfileError } = await admin
    .from("profiles").select("role").eq("id", userData.user.id).maybeSingle();
  if (adminProfileError || adminProfile?.role !== "admin") {
    return reply({ error: "Зөвхөн удирдлага жолоочийн эрх үүсгэнэ." }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return reply({ error: "Хүсэлтийн өгөгдөл буруу байна." }, 400); }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const requestedDriverId = String(body.driver_id ?? "").trim();
  const legacyDriverUsername = String(body.driver_username ?? "").trim();
  const displayName = String(body.display_name ?? "").trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply({ error: "Жолоочийн Gmail хаяг буруу байна." }, 400);
  }
  if (password.length < 8) return reply({ error: "Нууц үг хамгийн багадаа 8 тэмдэгт байна." }, 400);
  if (!displayName) return reply({ error: "Жолоочийн нэр дутуу байна." }, 400);
  if (!requestedDriverId && !legacyDriverUsername) {
    return reply({ error: "Жолоочийн үндсэн бүртгэлийн ID олдсонгүй." }, 400);
  }

  let driverQuery = admin.from("fleet_drivers")
    .select("id,full_name,driver_username,auth_user_id,active");
  driverQuery = requestedDriverId
    ? driverQuery.eq("id", requestedDriverId)
    : driverQuery.eq("driver_username", legacyDriverUsername);
  const { data: driver, error: driverError } = await driverQuery.maybeSingle();
  if (driverError) return reply({ error: "Жолоочийн үндсэн бүртгэлийг уншиж чадсангүй." }, 500);
  if (!driver || !driver.active) return reply({ error: "Идэвхтэй жолоочийн бүртгэл олдсонгүй." }, 404);

  let linkedProfile: { id: string; role: string; driver_username: string | null } | null = null;
  if (driver.auth_user_id) {
    const { data, error } = await admin.from("profiles")
      .select("id,role,driver_username").eq("id", driver.auth_user_id).maybeSingle();
    if (error) return reply({ error: "Одоогийн Auth холбоосыг шалгаж чадсангүй." }, 500);
    linkedProfile = data;
    if (linkedProfile && linkedProfile.role !== "driver") {
      return reply({ error: "Энэ жолооч удирдлагын хэрэглэгчтэй холбогдсон байна." }, 409);
    }
  }

  if (driver.driver_username && linkedProfile?.driver_username &&
      driver.driver_username !== linkedProfile.driver_username) {
    return reply({ error: "Жолооч болон Auth профайлын username зөрүүтэй байна. Админ шалгалт шаардлагатай." }, 409);
  }

  const driverUsername = String(
    driver.driver_username || linkedProfile?.driver_username ||
    `driver-${String(driver.id).replace(/-/g, "")}`
  ).trim();

  const { data: usernameProfile, error: usernameLookupError } = await admin
    .from("profiles").select("id,role,driver_username")
    .eq("driver_username", driverUsername).maybeSingle();
  if (usernameLookupError) return reply({ error: "Жолоочийн username давхцаж байгаа эсэхийг шалгаж чадсангүй." }, 500);
  if (usernameProfile && usernameProfile.id !== (linkedProfile?.id || null)) {
    if (usernameProfile.role !== "driver") {
      return reply({ error: "Энэ username удирдлагын хэрэглэгчид бүртгэлтэй байна." }, 409);
    }
    if (driver.auth_user_id && usernameProfile.id !== driver.auth_user_id) {
      return reply({ error: "Энэ жолоочийн username өөр хэрэглэгчид холбогдсон байна." }, 409);
    }
    linkedProfile = usernameProfile;
  }

  let userId = linkedProfile?.id || driver.auth_user_id || "";
  let createdUser = false;
  if (userId) {
    const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(userId, {
      email,
      email_confirm: true,
      password,
    });
    if (updateError || !updated.user) {
      return reply({ error: updateError?.message.includes("already")
        ? "Энэ Gmail хаяг өөр хэрэглэгчид бүртгэлтэй байна."
        : "Жолоочийн Gmail эрхийг шинэчилж чадсангүй." }, 400);
    }
  } else {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: "driver" },
    });
    if (createError || !created.user) {
      return reply({ error: createError?.message.includes("already")
        ? "Энэ Gmail хаяг аль хэдийн бүртгэлтэй байна."
        : "Жолоочийн Auth эрх үүсгэж чадсангүй." }, 400);
    }
    userId = created.user.id;
    createdUser = true;
  }

  const { error: profileWriteError } = await admin.from("profiles").upsert({
    id: userId,
    role: "driver",
    driver_username: driverUsername,
    display_name: displayName,
  }, { onConflict: "id" });
  if (profileWriteError) {
    if (createdUser) await admin.auth.admin.deleteUser(userId);
    return reply({ error: "Жолоочийн профайл хадгалагдсангүй." }, 500);
  }

  const { data: linkedDriver, error: linkError } = await admin.from("fleet_drivers")
    .update({
      driver_username: driverUsername,
      auth_user_id: userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", driver.id)
    .eq("active", true)
    .select("id")
    .maybeSingle();

  if (linkError || !linkedDriver) {
    if (createdUser) {
      await admin.from("profiles").delete().eq("id", userId);
      await admin.auth.admin.deleteUser(userId);
    }
    return reply({ error: "Auth эрх үүссэн боловч жолоочийн үндсэн бүртгэлтэй холбож чадсангүй." }, 500);
  }

  return reply({
    success: true,
    user_id: userId,
    driver_id: driver.id,
    driver_username: driverUsername,
    email,
  });
});
