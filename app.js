
/* NoiseWatch frontend. Demo mode works locally; configure Supabase for shared live data. */
(() => {
  const cfg = window.NOISEWATCH_CONFIG || {};
  const configured = cfg.supabaseUrl && cfg.supabaseAnonKey &&
    !cfg.supabaseUrl.includes("YOUR_") &&
    !cfg.supabaseAnonKey.includes("YOUR_");

  const sb = configured && window.supabase
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey)
    : null;

  let currentUser = null;
  let currentRole = "guest";
  let reports = [];
  let authorities = [];
  let authMode = "login";
  let map = null;
  let markers = [];
  let charts = {};

  const $ = id => document.getElementById(id);
  const localKey = "noisewatch_demo_reports_v1";
  const demoUsersKey = "noisewatch_demo_users_v1";
  const statuses = ["Submitted", "Under Review", "In Progress", "Resolved"];

  const demoUser = () => {
    try {
      return JSON.parse(localStorage.getItem("noisewatch_demo_session") || "null");
    } catch {
      return null;
    }
  };

  const toast = msg => {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2800);
  };

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

  const ref = () => "NW-" + Math.random().toString(36).slice(2, 7).toUpperCase();
  const isPrivileged = () => currentRole === "admin" || currentRole === "authority";

  function getLocal() {
    try {
      return JSON.parse(localStorage.getItem(localKey) || "[]");
    } catch {
      return [];
    }
  }

  function setLocal(a) {
    localStorage.setItem(localKey, JSON.stringify(a));
  }

  async function loadReports() {
    if (sb) {
      const { data, error } = await sb
        .from("complaints")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        toast(error.message);
        return;
      }

      reports = data || [];
    } else {
      reports = getLocal();
    }

    renderAll();
  }

  async function refreshIdentity() {
    if (sb) {
      const { data: { session } } = await sb.auth.getSession();

      if (session) {
        currentUser = session.user;

        const { data } = await sb
          .from("profiles")
          .select("full_name,role")
          .eq("id", session.user.id)
          .single();

        currentRole = data?.role || "resident";
        currentUser.full_name = data?.full_name || session.user.email;
      } else {
        currentUser = null;
        currentRole = "guest";
      }
    } else {
      currentUser = demoUser();
      currentRole = currentUser?.role || "guest";
    }

    $("user-name").textContent =
      currentUser?.full_name || currentUser?.email || "Guest user";

    $("user-role").textContent =
      currentRole === "guest"
        ? "Not signed in"
        : currentRole.charAt(0).toUpperCase() + currentRole.slice(1);

    $("user-avatar").textContent =
      (currentUser?.full_name || currentUser?.email || "G")
        .charAt(0).toUpperCase();

    $("auth-open").textContent = currentUser ? "↪" : "↗";
    $("auth-open").title = currentUser ? "Sign out" : "Sign in";

    $("auth-open-top").textContent =
      currentUser ? "Sign out" : "Sign in / Sign up";

    $("report-user-note").textContent = currentUser
      ? "Signed in. Your report will be saved to your account."
      : "Sign in or create an account before submitting a report.";

    $("admin-guard").classList.toggle("hidden", currentRole === "admin");
    $("admin-content").classList.toggle("hidden", currentRole !== "admin");

    const canAuthority = currentRole === "authority" || currentRole === "admin";
    $("authority-guard").classList.toggle("hidden", canAuthority);
    $("authority-content").classList.toggle("hidden", !canAuthority);
  }

  async function getProfileRole(user) {
    if (!sb) return "resident";

    const { data } = await sb
      .from("profiles")
      .select("role,full_name")
      .eq("id", user.id)
      .single();

    return data?.role || "resident";
  }

  // NOTIFICATIONS
  async function loadNotifications() {
    const bell = $("notification-open");
    const count = $("notification-count");
    const list = $("notification-list");

    if (!sb || !currentUser || !isPrivileged()) {
      bell.classList.add("hidden");
      $("notification-panel").classList.add("hidden");
      return;
    }

    bell.classList.remove("hidden");

    const { data, error } = await sb
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      console.error("Notification error:", error.message);
      return;
    }

    const items = data || [];
    const unread = items.filter(n => !n.is_read).length;

    count.textContent = unread;
    count.classList.toggle("hidden", unread === 0);

    list.innerHTML = items.length
      ? items.map(n => `
        <div class="notification-item ${n.is_read ? "" : "unread"}"
             data-notification-id="${esc(n.id)}">
          <b>${esc(n.title)}</b>
          <p>${esc(n.message)}</p>
          <small>${new Date(n.created_at).toLocaleString()}</small>
        </div>
      `).join("")
      : `<div class="empty-state">No notifications yet.</div>`;
  }

  $("notification-open").onclick = () => {
    $("notification-panel").classList.toggle("hidden");
    loadNotifications();
  };

  $("notification-close").onclick = () => {
    $("notification-panel").classList.add("hidden");
  };

  $("notification-list").onclick = async e => {
    const item = e.target.closest("[data-notification-id]");
    if (!item || !sb) return;

    const id = item.dataset.notificationId;

    const { error } = await sb
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id);

    if (error) {
      toast("Could not mark notification as read.");
      return;
    }

    await loadNotifications();
  };

  // NAVIGATION
  function page(name) {
    document.querySelectorAll(".page").forEach(p =>
      p.classList.toggle("active", p.id === "page-" + name)
    );

    document.querySelectorAll(".nav-link").forEach(b =>
      b.classList.toggle("active", b.dataset.page === name)
    );

    const titles = {
      home: ["COMMUNITY OVERVIEW", "A quieter community starts here."],
      report: ["COMMUNITY REPORTING", "Report a noise concern."],
      track: ["REPORT CENTRE", "Track your community reports."],
      dashboard: ["DATA & PERFORMANCE", "Community analytics dashboard."],
      map: ["GEOGRAPHIC VIEW", "Explore the noise map."],
      insights: ["PATTERN EXPLORER", "Community noise insights."],
      admin: ["MANAGEMENT / ADMIN", "Admin control centre."],
      authority: ["MANAGEMENT / AUTHORITY", "Authority response desk."]
    };

    $("crumb").textContent = titles[name]?.[0] || "NOISEWATCH";
    $("page-title").textContent = titles[name]?.[1] || "NoiseWatch";
    $("sidebar").classList.remove("open");

    if (name === "map") setTimeout(initMap, 100);
    if (name === "dashboard") setTimeout(renderCharts, 80);
    if (name === "admin" || name === "authority") renderManagement(name);

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-page]");
    if (b) {
      e.preventDefault();
      page(b.dataset.page);
    }
  });

  $("mobile-menu").onclick = () =>
    $("sidebar").classList.toggle("open");

  $("auth-open").onclick = () =>
    currentUser ? signOut() : $("auth-modal").classList.add("open");

  $("auth-open-top").onclick = () =>
    currentUser ? signOut() : $("auth-modal").classList.add("open");

  $("auth-close").onclick = () =>
    $("auth-modal").classList.remove("open");

  $("auth-modal").addEventListener("click", e => {
    if (e.target === $("auth-modal")) {
      $("auth-modal").classList.remove("open");
    }
  });

  document.querySelectorAll("[data-auth-tab]").forEach(b => {
    b.onclick = () => setAuthMode(b.dataset.authTab);
  });

  function setAuthMode(mode) {
    authMode = mode;

    document.querySelectorAll("[data-auth-tab]").forEach(b =>
      b.classList.toggle("selected", b.dataset.authTab === mode)
    );

    $("name-wrap").classList.toggle("hidden", mode !== "signup");
    $("auth-name").required = mode === "signup";

    $("auth-title").textContent =
      mode === "signup" ? "Create your account." : "Sign in to continue.";

    $("auth-subtitle").textContent =
      mode === "signup"
        ? "Join your community noise reporting portal."
        : "Access your reports and community workspace.";

    $("auth-submit").textContent =
      mode === "signup" ? "Create account →" : "Sign in →";

    $("auth-message").textContent = "";
  }

  // LOGIN AND SIGNUP
  $("auth-form").onsubmit = async e => {
    e.preventDefault();

    const email = $("auth-email").value.trim();
    const password = $("auth-password").value;
    const name = $("auth-name").value.trim();

    $("auth-submit").disabled = true;

    try {
      if (sb) {
        if (authMode === "signup") {
          const { data, error } = await sb.auth.signUp({
            email,
            password,
            options: { data: { full_name: name } }
          });

          if (error) throw error;

          if (data.session) {
            currentUser = data.user;
            currentRole = "resident";
          }

          $("auth-message").textContent =
            "Account created. If email confirmation is enabled, verify your email before signing in.";
        } else {
          const { data, error } = await sb.auth.signInWithPassword({
            email,
            password
          });

          if (error) throw error;

          currentUser = data.user;
          currentRole = await getProfileRole(data.user);

          $("auth-modal").classList.remove("open");
          toast("Signed in successfully.");
        }
      } else {
        let users = JSON.parse(localStorage.getItem(demoUsersKey) || "[]");

        if (authMode === "signup") {
          if (users.some(u => u.email === email)) {
            throw Error("An account with this email already exists.");
          }

          users.push({
            email,
            password,
            full_name: name,
            role: "resident"
          });

          localStorage.setItem(demoUsersKey, JSON.stringify(users));

          currentUser = {
            email,
            full_name: name,
            role: "resident"
          };

          localStorage.setItem(
            "noisewatch_demo_session",
            JSON.stringify(currentUser)
          );
        } else {
          const u = users.find(
            u => u.email === email && u.password === password
          );

          if (!u) {
            throw Error("Incorrect email or password. Create a demo account first.");
          }

          currentUser = u;
          currentRole = u.role;

          localStorage.setItem(
            "noisewatch_demo_session",
            JSON.stringify(u)
          );

          $("auth-modal").classList.remove("open");
          toast("Signed in (local demo).");
        }
      }

      await refreshIdentity();
      await loadReports();
      await loadNotifications();

    } catch (err) {
      $("auth-message").textContent =
        err.message || "Something went wrong.";
    } finally {
      $("auth-submit").disabled = false;
    }
  };

  async function signOut() {
    if (sb) {
      await sb.auth.signOut();
    } else {
      localStorage.removeItem("noisewatch_demo_session");
    }

    currentUser = null;
    currentRole = "guest";

    await refreshIdentity();
    await loadNotifications();

    toast("Signed out.");
  }

  $("auth-open").addEventListener("contextmenu", e => {
    e.preventDefault();
    if (currentUser) signOut();
  });

  // SUBMIT COMPLAINT
  $("report-form").onsubmit = async e => {
    e.preventDefault();

    if (!currentUser) {
      $("auth-modal").classList.add("open");
      toast("Please sign in before submitting.");
      return;
    }

    const item = {
      reference: ref(),
      user_id: sb ? currentUser.id : null,
      owner_email: currentUser.email,
      category: $("noise-type").value,
      observed_date: $("noise-date").value,
      observed_time: $("noise-time").value,
      duration: $("duration").value,
      location: $("location").value.trim(),
      latitude: $("latitude").value ? Number($("latitude").value) : null,
      longitude: $("longitude").value ? Number($("longitude").value) : null,
      description: $("description").value.trim(),
      status: "Submitted",
      authority_note: "",
      created_at: new Date().toISOString()
    };

    if ((item.latitude === null) !== (item.longitude === null)) {
      toast("Enter both latitude and longitude, or leave both blank.");
      return;
    }

    try {
      if (sb) {
        const { error } = await sb.from("complaints").insert(item);
        if (error) throw error;
      } else {
        item.id = crypto.randomUUID
          ? crypto.randomUUID()
          : String(Date.now());

        const all = getLocal();
        all.unshift(item);
        setLocal(all);
      }

      $("report-form").reset();
      $("noise-date").value = new Date().toISOString().slice(0, 10);

      await loadReports();

      toast("Report submitted. Reference: " + item.reference);
      page("track");

    } catch (err) {
      toast(err.message || "Could not submit report.");
    }
  };

  $("noise-date").value = new Date().toISOString().slice(0, 10);

  function normalizeStatus(s) {
    return String(s || "Submitted").toLowerCase().replaceAll(" ", "");
  }

  function statusBadge(s) {
    return `<span class="status ${normalizeStatus(s)}">${esc(s)}</span>`;
  }

  function renderRecent() {
    const items = reports.slice(0, 5);

    $("recent-list").innerHTML = items.length
      ? items.map(r => `
        <div class="report-row">
          <div class="report-symbol">⌁</div>
          <div>
            <b>${esc(r.category)} · ${esc(r.location)}</b>
            <small>${esc(r.reference)} · ${esc(r.observed_date || "")}</small>
          </div>
          ${statusBadge(r.status)}
        </div>
      `).join("")
      : `<div class="empty-state">No reports yet. Submit the first community report.</div>`;
  }

  function renderStats() {
    const total = reports.length;
    const resolved = reports.filter(r => r.status === "Resolved").length;
    const progress = reports.filter(r =>
      ["Under Review", "In Progress"].includes(r.status)
    ).length;

    const open = total - resolved - progress;

    ["stat-total", "dash-total"].forEach(id =>
      $(id).textContent = total
    );

    $("stat-resolved").textContent = resolved;
    $("stat-progress").textContent = progress;
    $("stat-open").textContent = open;

    $("dash-rate").textContent =
      (total ? Math.round(resolved / total * 100) : 0) + "%";

    $("dash-locations").textContent =
      new Set(reports.map(r => r.location.toLowerCase())).size;

    const counts = {};
    reports.forEach(r =>
      counts[r.category] = (counts[r.category] || 0) + 1
    );

    $("dash-category").textContent =
      Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
  }

  
function tableHTML(items, manage = false, showAssign = false) {
  if (!items.length) {
    return `<div class="empty-state">No complaints found.</div>`;
  }

  return `
    <table>
      <thead>
        <tr>
          <th>REFERENCE</th>
          <th>NOISE / LOCATION</th>
          <th>DATE</th>
          <th>STATUS</th>
          ${manage ? "<th>UPDATE</th>" : ""}
        </tr>
      </thead>
      <tbody>
        ${items.map(r => `
          <tr>
            <td>
              <b>${esc(r.reference)}</b><br>
              <small>${esc(r.owner_email || "")}</small>
            </td>
            <td>
              <b>${esc(r.category)}</b><br>
              ${esc(r.location)}
            </td>
            <td>${esc(r.observed_date || "—")}</td>
            <td>${statusBadge(r.status)}</td>
            ${manage ? `
              <td>
                ${showAssign ? `
                  <label>Assign Authority</label>
                  <select class="assign-select" data-assign="${esc(r.id)}">
                    <option value="">Unassigned</option>
                    ${authorities.map(a => `
                      <option value="${esc(a.id)}"
                        ${r.assigned_to === a.id ? "selected" : ""}>
                        ${esc(a.full_name || a.email || "Authority")}
                      </option>
                    `).join("")}
                  </select>
                ` : ""}
                <select class="status-select" data-id="${esc(r.id)}">
                  ${statuses.map(s =>
                    `<option ${r.status === s ? "selected" : ""}>${s}</option>`
                  ).join("")}
                </select>
                <input class="note-input" data-note="${esc(r.id)}"
                  placeholder="Authority note"
                  value="${esc(r.authority_note || "")}">
                <button class="table-action" data-save="${esc(r.id)}">Save</button>
              </td>
            ` : ""}
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}


  function renderTrack() {
    const q = $("track-search").value.toLowerCase();
    const st = $("track-status").value;

    const list = reports.filter(r =>
      (currentRole === "admin" ||
       currentRole === "authority" ||
       r.owner_email === currentUser?.email) &&
      (!st || r.status === st) &&
      [r.reference, r.category, r.location].join(" ").toLowerCase().includes(q)
    );

    $("track-list").innerHTML = tableHTML(list);
  }

  $("track-search").oninput = renderTrack;
  $("track-status").onchange = renderTrack;

  function renderCharts() {
    if (!window.Chart) return;

    const categories = {};
    reports.forEach(r =>
      categories[r.category] = (categories[r.category] || 0) + 1
    );

    const status = {};
    statuses.forEach(s =>
      status[s] = reports.filter(r => r.status === s).length
    );

    Object.values(charts).forEach(c => c.destroy());
    charts = {};

    const base = {
      responsive: true,
      plugins: {
        legend: {
          position: "bottom",
          labels: { boxWidth: 9, font: { size: 10 } }
        }
      }
    };

    charts.cat = new Chart($("category-chart"), {
      type: "doughnut",
      data: {
        labels: Object.keys(categories),
        datasets: [{
          data: Object.values(categories),
          backgroundColor: [
            "#3977b9", "#7db6d8", "#274c70",
            "#8bc5b3", "#d8b36c", "#9b8ac4", "#aab8c7"
          ],
          borderWidth: 0
        }]
      },
      options: base
    });

    charts.stat = new Chart($("status-chart"), {
      type: "bar",
      data: {
        labels: Object.keys(status),
        datasets: [{
          label: "Reports",
          data: Object.values(status),
          backgroundColor: [
            "#6d9fc6", "#d8b36c", "#7db6d8", "#58a58b"
          ],
          borderRadius: 6
        }]
      },
      options: {
        ...base,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } }
        }
      }
    });
  }

  function initMap() {
    if (!window.L) return;

    if (!map) {
      map = L.map("noise-map").setView([10.8505, 76.2711], 7);

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors"
      }).addTo(map);
    }

    markers.forEach(m => m.remove());
    markers = [];

    const mapped = reports.filter(r =>
      Number.isFinite(Number(r.latitude)) &&
      Number.isFinite(Number(r.longitude)) &&
      r.latitude !== null &&
      r.longitude !== null
    );

    mapped.forEach(r => {
      const m = L.marker([r.latitude, r.longitude])
        .addTo(map)
        .bindPopup(`
          <b>${esc(r.category)}</b><br>
          ${esc(r.location)}<br>
          ${esc(r.status)}<br>
          <small>${esc(r.reference)}</small>
        `);

      markers.push(m);
    });

    $("map-count").textContent = mapped.length + " mapped reports";

    if (mapped.length) {
      const group = L.featureGroup(markers);
      map.fitBounds(group.getBounds().pad(.2));
    }

    setTimeout(() => map.invalidateSize(), 100);
  }

  function renderInsights() {
    const counts = {};
    reports.forEach(r =>
      counts[r.category] = (counts[r.category] || 0) + 1
    );

    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const resolved = reports.filter(r => r.status === "Resolved").length;

    const loc = {};
    reports.forEach(r =>
      loc[r.location] = (loc[r.location] || 0) + 1
    );

    const hotspot = Object.entries(loc).sort((a, b) => b[1] - a[1])[0];

    const cards = [
      [
        "Most reported category",
        top ? top[0] : "No data yet",
        top
          ? `${top[1]} of ${reports.length} reports fall under this category.`
          : "Submit reports to reveal the most common noise category."
      ],
      [
        "Resolution progress",
        reports.length ? Math.round(resolved / reports.length * 100) + "%" : "0%",
        `${resolved} of ${reports.length} submitted reports are marked resolved.`
      ],
      [
        "Frequent location",
        hotspot ? hotspot[0] : "No data yet",
        hotspot
          ? `${hotspot[1]} report(s) are associated with this location.`
          : "Location patterns will appear as reports are submitted."
      ]
    ];

    $("insight-cards").innerHTML = cards.map(c => `
      <article class="insight-card">
        <div class="eyebrow">${esc(c[0])}</div>
        <div class="insight-number">${esc(c[1])}</div>
        <b>What the data suggests</b>
        <p>${esc(c[2])}</p>
      </article>
    `).join("");
  }

 
async function renderManagement(which) {
  const allowed = which === "admin"
    ? currentRole === "admin"
    : currentRole === "authority";

  if (!allowed) return;

  let items = reports;

  if (which === "admin" && sb) {
    const { data, error } = await sb
      .from("profiles")
      .select("id,full_name")
      .eq("role", "authority");

    if (error) {
      toast("Could not load authorities: " + error.message);
      return;
    }

    authorities = data || [];
  }

  if (which === "authority") {
    items = reports.filter(r => r.assigned_to === currentUser?.id);
  }

  const target = which === "admin" ? "admin-list" : "authority-list";

  $(target).innerHTML = tableHTML(items, true, which === "admin");

  $(target).querySelectorAll("[data-save]").forEach(b => {
    b.onclick = async () => {
      const id = b.dataset.save;

      const status = $(target)
        .querySelector(`select[data-id="${CSS.escape(id)}"]`).value;

      const note = $(target)
        .querySelector(`[data-note="${CSS.escape(id)}"]`).value;

      const updateData = {
        status,
        authority_note: note,
        updated_at: new Date().toISOString()
      };

      if (which === "admin") {
        updateData.assigned_to = $(target)
          .querySelector(`[data-assign="${CSS.escape(id)}"]`).value || null;
      }

      try {
        if (sb) {
          const { error } = await sb
            .from("complaints")
            .update(updateData)
            .eq("id", id);

          if (error) throw error;
        } else {
          const all = getLocal().map(r =>
            String(r.id) === String(id)
              ? { ...r, ...updateData }
              : r
          );

          setLocal(all);
        }

        await loadReports();
        toast("Complaint updated successfully.");
      } catch (err) {
        toast(err.message || "Update failed.");
      }
    };
  });
}


  $("admin-refresh").onclick = loadReports;
  $("authority-refresh").onclick = loadReports;

  function renderAll() {
    renderStats();
    renderRecent();
    renderTrack();
    renderInsights();

    if ($("page-dashboard").classList.contains("active")) renderCharts();
    if ($("page-map").classList.contains("active")) initMap();
    if ($("page-admin").classList.contains("active")) renderManagement("admin");
    if ($("page-authority").classList.contains("active")) renderManagement("authority");
  }

  // START APP
  async function start() {
    if (sb) {
      sb.auth.onAuthStateChange(async (_event, session) => {
        currentUser = session?.user || null;
        currentRole = currentUser
          ? await getProfileRole(currentUser)
          : "guest";

        await refreshIdentity();
        await loadReports();
        await loadNotifications();
      });
    }

    await refreshIdentity();
    await loadReports();
    await loadNotifications();

    setInterval(() => {
      if (currentUser && isPrivileged()) {
        loadNotifications();
      }
    }, 15000);

    if (!sb) {
      $("updated-label").textContent =
        "Local demo mode · data stays in this browser";
    } else {
      $("updated-label").textContent = "Connected to Supabase";
    }
  }

  start();
})();
