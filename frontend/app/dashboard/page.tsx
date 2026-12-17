"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, apiBlob, getUser, LeaveEntitlements, LeaveRequest, User } from "../lib/api";

const publicHolidays2026 = [
  ["01 Jan", "New Year's Day"],
  ["02 Jan", "New Year's Holiday"],
  ["01 Feb", "Abolition of Slavery"],
  ["01 Feb", "Thaipoosam Cavadee"],
  ["15 Feb", "Maha Shivaratree"],
  ["17 Feb", "Chinese Spring Festival"],
  ["12 Mar", "Independence and Republic Day"],
  ["19 Mar", "Ougadi"],
  ["21 Mar", "Eid-Ul-Fitr (subject to moon sighting)"],
  ["01 May", "Labour Day"],
  ["15 Aug", "Assumption Day"],
  ["15 Sep", "Ganesh Chaturthi"],
  ["02 Nov", "Arrival of Indentured Labourers"],
  ["08 Nov", "Diwali"],
  ["09 Nov", "Diwali in lieu"],
  ["25 Dec", "Christmas Day"],
];

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function todayInputValue() {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export default function Dashboard() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<"dashboard" | "settings">("dashboard");
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [leaveType, setLeaveType] = useState("Annual");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [entitlements, setEntitlements] = useState<LeaveEntitlements | null>(null);
  const [managementUsers, setManagementUsers] = useState<Array<{ id: number; username: string; name: string; role: string; is_active: boolean }>>([]);
  const [leavePolicy, setLeavePolicy] = useState<{ id?: number; annual_days: number; sick_days: number; personal_days: number } | null>(null);
  const [passwordReset, setPasswordReset] = useState<{ id?: number; password_reset_enabled: boolean } | null>(null);
  const [passwordResetRequests, setPasswordResetRequests] = useState<Array<{ id: number; username: string; name: string; requested_at: string }>>([]);
  const [holidays, setHolidays] = useState<Array<{ id: number; name: string; holiday_date: string; year: number; notes: string }>>([]);
  const [upcomingEvents, setUpcomingEvents] = useState<Array<{ id: number; title: string; event_date: string; description: string }>>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [profilePicture, setProfilePicture] = useState("");
  const [profilePictureFile, setProfilePictureFile] = useState<File | null>(null);
  const [savingProfilePicture, setSavingProfilePicture] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await api<LeaveRequest[]>("/leave-requests/");
      setRequests(data);
      if (getUser()?.role === "employee") {
        setEntitlements(await api<LeaveEntitlements>("/leave-entitlements/"));
      }
      const sessionUser = getUser();
      if (sessionUser?.role === "hr") {
        setManagementUsers(await api<typeof managementUsers>("/users/"));
        setPasswordResetRequests(await api<typeof passwordResetRequests>("/password-reset-requests/"));
        const policies = await api<Array<{ id: number; annual_days: number; sick_days: number; personal_days: number }>>("/leave-policy/");
        setLeavePolicy(policies[0] ?? { annual_days: 20, sick_days: 15, personal_days: 0 });
        const settings = await api<Array<{ id: number; password_reset_enabled: boolean }>>("/system-settings/");
        setPasswordReset(settings[0] ?? { password_reset_enabled: true });
      }
      setUpcomingEvents(await api<typeof upcomingEvents>("/upcoming-events/"));
      setHolidays(await api<typeof holidays>("/public-holidays/"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load requests");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const sessionUser = getUser();
    if (!sessionUser) {
      router.replace("/");
      return;
    }
    setUser(sessionUser);
    load();
  }, [router]);

  const pending = useMemo(
    () => requests.filter((request) => request.status === "pending"),
    [requests],
  );

  async function createRequest(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      await api<LeaveRequest>("/leave-requests/", {
        method: "POST",
        body: JSON.stringify({
          start_date: startDate,
          end_date: endDate,
          leave_type: leaveType,
          reason,
        }),
      });
      setStartDate("");
      setEndDate("");
      setReason("");
      setNotice("Leave request submitted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit request");
    } finally {
      setSubmitting(false);
    }
  }

  async function decide(request: LeaveRequest, decision: "approved" | "rejected") {
    setError("");
    setNotice("");
    const note = window.prompt(
      decision === "approved"
        ? "Optional note for the employee"
        : "Optional reason for rejection",
      "",
    );
    if (note === null) return;

    try {
      await api<LeaveRequest>(`/leave-requests/${request.id}/decide/`, {
        method: "POST",
        body: JSON.stringify({ decision, hr_note: note }),
      });
      setNotice(`Request ${decision}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save decision");
    }
  }

  async function addUser() {
    const username = window.prompt("Username");
    if (!username) return;
    const name = window.prompt("Full name", "") || "";
    const role = window.prompt("Role: employee or hr", "employee")?.toLowerCase();
    if (!role || !["employee", "hr"].includes(role)) return;
    const password = window.prompt("Initial password", "Demo!ChangeMe123") || "";
    const [first_name = "", ...lastParts] = name.trim().split(/\s+/);
    try {
      await api("/users/", {
        method: "POST",
        body: JSON.stringify({
          username,
          first_name,
          last_name: lastParts.join(" "),
          role,
          password,
          is_active: true,
        }),
      });
      setNotice("Account added.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add account");
    }
  }

  async function toggleUserActive(account: (typeof managementUsers)[number]) {
    const action = account.is_active ? "deactivate" : "reactivate";
    if (!window.confirm(`${action[0].toUpperCase()}${action.slice(1)} this account?`)) return;
    try {
      if (account.is_active) {
        await api(`/users/${account.id}/`, { method: "DELETE" });
      } else {
        await api(`/users/${account.id}/`, {
          method: "PATCH",
          body: JSON.stringify({ is_active: true }),
        });
      }
      setNotice(`Account ${action}d.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} account`);
    }
  }

  async function savePolicy() {
    if (!leavePolicy) return;
    const annual = window.prompt("Annual leave days", String(leavePolicy.annual_days));
    if (annual === null) return;
    const sick = window.prompt("Sick leave days", String(leavePolicy.sick_days));
    if (sick === null) return;
    const personal = window.prompt("Personal leave days (0 if not statutory)", String(leavePolicy.personal_days));
    if (personal === null) return;
    const body = {
      annual_days: Number(annual),
      sick_days: Number(sick),
      personal_days: Number(personal),
    };
    try {
      if (leavePolicy.id) {
        await api(`/leave-policy/${leavePolicy.id}/`, { method: "PATCH", body: JSON.stringify(body) });
      } else {
        await api("/leave-policy/", { method: "POST", body: JSON.stringify(body) });
      }
      setNotice("Leave policy updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update leave policy");
    }
  }

  async function togglePasswordReset() {
    if (!passwordReset) return;
    const body = { password_reset_enabled: !passwordReset.password_reset_enabled };
    try {
      if (passwordReset.id) {
        await api(`/system-settings/${passwordReset.id}/`, { method: "PATCH", body: JSON.stringify(body) });
      } else {
        await api("/system-settings/", { method: "POST", body: JSON.stringify(body) });
      }
      setNotice("Forgot-password setting updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password-reset setting");
    }
  }

  async function addHoliday() {
    const name = window.prompt("Public holiday name");
    if (!name) return;
    const holidayDate = window.prompt("Date (YYYY-MM-DD)");
    if (!holidayDate) return;
    const notes = window.prompt("Notes (optional)", "") || "";
    try {
      await api("/public-holidays/", {
        method: "POST",
        body: JSON.stringify({ name, holiday_date: holidayDate, year: Number(holidayDate.slice(0, 4)), notes }),
      });
      setNotice("Public holiday added.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add public holiday");
    }
  }

  async function removeHoliday(id: number) {
    if (!window.confirm("Remove this public holiday?")) return;
    try {
      await api(`/public-holidays/${id}/`, { method: "DELETE" });
      setNotice("Public holiday removed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove public holiday");
    }
  }

  async function addUpcomingEvent() {
    const title = window.prompt("Event title");
    if (!title) return;
    const eventDate = window.prompt("Event date (YYYY-MM-DD)");
    if (!eventDate) return;
    const description = window.prompt("Announcement (optional)", "") || "";
    try {
      await api("/upcoming-events/", {
        method: "POST",
        body: JSON.stringify({ title, event_date: eventDate, description }),
      });
      setNotice("Upcoming event announced.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not announce event");
    }
  }

  async function removeUpcomingEvent(id: number) {
    if (!window.confirm("Remove this upcoming event?")) return;
    try {
      await api(`/upcoming-events/${id}/`, { method: "DELETE" });
      setNotice("Upcoming event removed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove event");
    }
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    setChangingPassword(true);
    try {
      await api("/auth/change-password/", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice("Password changed successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change password");
    } finally {
      setChangingPassword(false);
    }
  }

  async function loadProfilePicture() {
    try {
      const picture = await apiBlob("/auth/profile-picture/");
      setProfilePicture(picture ? URL.createObjectURL(picture) : "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load profile picture");
    }
  }

  async function saveProfilePicture(event: React.FormEvent) {
    event.preventDefault();
    if (!profilePictureFile) return;
    setSavingProfilePicture(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("picture", profilePictureFile);
      await api("/auth/profile-picture/", { method: "PUT", body: formData });
      setProfilePictureFile(null);
      setNotice("Profile picture updated.");
      await loadProfilePicture();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update profile picture");
    } finally {
      setSavingProfilePicture(false);
    }
  }

  async function resolvePasswordResetRequest(request: (typeof passwordResetRequests)[number]) {
    const temporaryPassword = window.prompt(
      `Set a temporary password for ${request.name || request.username}. Share it with them securely.`,
    );
    if (!temporaryPassword) return;
    if (temporaryPassword.length < 8) {
      setError("Temporary passwords must be at least 8 characters.");
      return;
    }
    try {
      await api(`/password-reset-requests/${request.id}/resolve/`, {
        method: "POST",
        body: JSON.stringify({ temporary_password: temporaryPassword }),
      });
      setNotice(`Temporary password set for @${request.username}. Share it securely.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resolve password request");
    }
  }

  useEffect(() => {
    return () => {
      if (profilePicture.startsWith("blob:")) URL.revokeObjectURL(profilePicture);
    };
  }, [profilePicture]);

  function logout() {
    localStorage.removeItem("leave_access");
    localStorage.removeItem("leave_refresh");
    localStorage.removeItem("leave_user");
    router.replace("/");
  }

  if (!user) return null;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark small" aria-hidden="true">G</span> Grubbs Leave</div>
        <div className="account">
          <div><strong>{user.name}</strong><span>{user.role}</span></div>
          <button
            className="button ghost"
            type="button"
            onClick={() => {
              const nextView = activeView === "settings" ? "dashboard" : "settings";
              setActiveView(nextView);
              if (nextView === "settings") void loadProfilePicture();
              setError("");
              setNotice("");
            }}
          >
            {activeView === "settings" ? "Dashboard" : "Settings"}
          </button>
          <button className="button ghost" type="button" onClick={logout}>Sign out</button>
        </div>
      </header>

      <div className="content">
        {notice && <div className="alert success" role="status">{notice}</div>}
        {error && <div className="alert error" role="alert">{error}</div>}
        {activeView === "settings" ? (
          <section className="settings-panel" aria-labelledby="settings-title">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Your account</p>
                <h1 id="settings-title">Settings</h1>
              </div>
            </div>
            <div className="settings-grid">
              <section className="panel profile-settings" aria-labelledby="picture-title">
                <h2 id="picture-title">Profile picture</h2>
                <div className="profile-picture-row">
                  <div className="profile-avatar">
                    {profilePicture ? (
                      <img src={profilePicture} alt={`${user.name}'s profile`} />
                    ) : (
                      <span aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <form onSubmit={saveProfilePicture}>
                    <label htmlFor="profile-picture">Choose an image</label>
                    <input
                      id="profile-picture"
                      type="file"
                      accept="image/*"
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        if (!file) return;
                        if (!file.type.startsWith("image/")) {
                          setError("Choose an image file.");
                          setProfilePictureFile(null);
                          event.target.value = "";
                          return;
                        }
                        if (file.size > 5 * 1024 * 1024) {
                          setError("Profile pictures must be 5 MB or smaller.");
                          setProfilePictureFile(null);
                          event.target.value = "";
                          return;
                        }
                        setError("");
                        setProfilePictureFile(file);
                        setProfilePicture(URL.createObjectURL(file));
                      }}
                    />
                    <p className="muted password-help">Image files up to 5 MB.</p>
                    <button className="button primary" type="submit" disabled={!profilePictureFile || savingProfilePicture}>
                      {savingProfilePicture ? "Saving..." : "Save picture"}
                    </button>
                  </form>
                </div>
              </section>
              <section className="panel password-panel" aria-labelledby="password-title">
                <p className="eyebrow">Account security</p>
                <h2 id="password-title">Change password</h2>
                <form onSubmit={changePassword}>
                  <label htmlFor="current-password">Current password</label>
                  <input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    required
                  />
                  <label htmlFor="new-password">New password</label>
                  <input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                  />
                  <label htmlFor="confirm-password">Confirm new password</label>
                  <input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                  />
                  <p className="muted password-help">Use at least 8 characters. Your current password is needed to confirm the change.</p>
                  <button className="button primary" type="submit" disabled={changingPassword}>
                    {changingPassword ? "Changing password..." : "Update password"}
                  </button>
                </form>
              </section>
            </div>
          </section>
        ) : user.role === "employee" ? (
          <>
            <section className="leave-overview" aria-labelledby="balances-title">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Mauritius entitlements</p>
                  <h1 id="balances-title">Leave balance</h1>
                </div>
                <span className="year-badge">{entitlements?.year ?? new Date().getFullYear()}</span>
              </div>
              <div className="balance-grid">
                <BalanceCard label="Annual leave" balance={entitlements?.annual} tone="annual" />
                <BalanceCard label="Sick leave" balance={entitlements?.sick} tone="sick" />
                <BalanceCard label="Personal leave" balance={entitlements?.personal} tone="personal" />
              </div>
              <p className="law-note">
                {entitlements?.disclaimer ||
                  "Planning figures based on Mauritius employment-law baselines. Actual entitlements depend on service, workweek, contract and employer policy."}
              </p>
            </section>

            <section className="holiday-panel" aria-labelledby="holidays-title">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Mauritius calendar</p>
                  <h2 id="holidays-title">Public holidays 2026</h2>
                </div>
              </div>
              <HolidayCalendar holidays={holidays} />
              <p className="law-note">Lunar and other variable dates must be confirmed by the official annual government notice.</p>
            </section>

            {upcomingEvents.length > 0 && (
              <section className="events-panel" aria-labelledby="events-title">
                <div className="panel-heading">
                  <div><p className="eyebrow">From HR</p><h2 id="events-title">Upcoming events</h2></div>
                </div>
                <div className="event-grid">
                  {upcomingEvents.map((event) => (
                    <article className="event-item" key={event.id}>
                      <strong>{formatDate(event.event_date)}</strong>
                      <span>{event.title}</span>
                      {event.description && <small>{event.description}</small>}
                    </article>
                  ))}
                </div>
              </section>
            )}

            <div className="employee-grid">
            <section className="panel request-panel" aria-labelledby="request-title">
              <p className="eyebrow">New request</p>
              <h1 id="request-title">Request time off</h1>
              <form onSubmit={createRequest}>
                <div className="field-row">
                  <div>
                    <label htmlFor="start">Start date</label>
                    <input id="start" type="date" min={todayInputValue()} value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
                  </div>
                  <div>
                    <label htmlFor="end">End date</label>
                    <input id="end" type="date" min={startDate || todayInputValue()} value={endDate} onChange={(event) => setEndDate(event.target.value)} required />
                  </div>
                </div>
                <label htmlFor="type">Leave type</label>
                <select id="type" value={leaveType} onChange={(event) => setLeaveType(event.target.value)}>
                  <option>Annual</option>
                  <option>Personal</option>
                  <option>Sick</option>
                  <option>Unpaid</option>
                </select>
                <label htmlFor="reason">Reason <span className="optional">(optional)</span></label>
                <textarea id="reason" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Add any useful context" />
                <button className="button primary" type="submit" disabled={submitting}>
                  {submitting ? "Submitting..." : "Submit request"}
                </button>
              </form>
            </section>

            <section className="panel" aria-labelledby="history-title">
              <div className="panel-heading">
                <div><p className="eyebrow">Your time off</p><h1 id="history-title">Request history</h1></div>
                <button className="icon-button" type="button" onClick={load} aria-label="Refresh requests">↻</button>
              </div>
              {loading ? <p className="muted">Loading requests...</p> : (
                <RequestList requests={requests} />
              )}
            </section>
            </div>
          </>
        ) : (
          <section className="manager-view" aria-labelledby="manager-title">
            <div className="panel-heading manager-heading">
              <div>
                <p className="eyebrow">HR management</p>
                <h1 id="manager-title">Leave requests</h1>
              </div>
              {user.role === "hr" && <div className="count"><strong>{pending.length}</strong><span>pending</span></div>}
            </div>
            <section className="management-panel" aria-labelledby="management-title">
              <div className="panel-heading">
                <div><p className="eyebrow">System administration</p><h2 id="management-title">Configuration</h2></div>
              </div>
              <div className="management-actions">
                <button className="button primary" type="button" onClick={addUser}>Add account</button>
                <button className="button ghost" type="button" onClick={savePolicy}>Configure leave policy</button>
                {user.role === "hr" && <button className="button ghost" type="button" onClick={addHoliday}>Add public holiday</button>}
                {user.role === "hr" && <button className="button ghost" type="button" onClick={addUpcomingEvent}>Announce upcoming event</button>}
                <button className="button ghost" type="button" onClick={togglePasswordReset}>
                  {passwordReset?.password_reset_enabled ? "Disable" : "Enable"} forgot password
                </button>
              </div>
              <div className="management-lists">
                <div>
                  <strong>Accounts</strong>
                  {managementUsers.map((account) => (
                    <div className="management-row" key={account.id}>
                      <span>{account.name || account.username}<small>{account.role} · @{account.username} · {account.is_active ? "active" : "inactive"}</small></span>
                      {account.id !== user.id && (
                        <button
                          className={`button ${account.is_active ? "reject" : "approve"}`}
                          type="button"
                          onClick={() => toggleUserActive(account)}
                        >
                          {account.is_active ? "Deactivate" : "Reactivate"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {user.role === "hr" && (
                  <div>
                    <strong>Password-help requests</strong>
                    {passwordResetRequests.length === 0 ? (
                      <p className="empty">No pending password-help requests.</p>
                    ) : passwordResetRequests.map((request) => (
                      <div className="management-row" key={request.id}>
                        <span>
                          {request.name || request.username}
                          <small>@{request.username} · {new Date(request.requested_at).toLocaleString()}</small>
                        </span>
                        <button className="button approve" type="button" onClick={() => resolvePasswordResetRequest(request)}>
                          Set temporary password
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {user.role === "hr" && (
                  <div>
                    <strong>Public holidays</strong>
                    {holidays.map((holiday) => (
                      <div className="management-row" key={holiday.id}>
                        <span>{holiday.name}<small>{formatDate(holiday.holiday_date)}</small></span>
                        <button className="button reject" type="button" onClick={() => removeHoliday(holiday.id)}>Remove</button>
                      </div>
                    ))}
                  </div>
                )}
                {user.role === "hr" && (
                  <div>
                    <strong>Upcoming events</strong>
                    {upcomingEvents.map((event) => (
                      <div className="management-row" key={event.id}>
                        <span>{event.title}<small>{formatDate(event.event_date)}</small></span>
                        <button className="button reject" type="button" onClick={() => removeUpcomingEvent(event.id)}>Remove</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
            {user.role === "hr" && (loading ? <p className="muted">Loading requests...</p> : (
              <div className="manager-table-wrap">
                <table>
                  <thead>
                    <tr><th>Employee</th><th>Dates</th><th>Type</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr>
                  </thead>
                  <tbody>
                    {requests.map((request) => (
                      <tr key={request.id}>
                        <td><strong>{request.employee_name}</strong><span className="table-meta">{request.reason || "No reason provided"}</span></td>
                        <td><strong>{formatDate(request.start_date)}</strong>{request.start_date !== request.end_date && <span className="table-meta">to {formatDate(request.end_date)}</span>}</td>
                        <td>{request.leave_type}</td>
                        <td><StatusBadge status={request.status} /></td>
                        <td className="actions">
                          {request.status === "pending" ? (
                            <>
                              <button className="button approve" type="button" onClick={() => decide(request, "approved")}>Approve</button>
                              <button className="button reject" type="button" onClick={() => decide(request, "rejected")}>Reject</button>
                            </>
                          ) : <span className="table-meta">Reviewed</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {requests.length === 0 && <p className="empty">No leave requests have been submitted.</p>}
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}

function StatusBadge({ status }: { status: LeaveRequest["status"] }) {
  return <span className={`status ${status}`}>{status}</span>;
}

function HolidayCalendar({
  holidays,
}: {
  holidays: Array<{ id: number; name: string; holiday_date: string; year: number; notes: string }>;
}) {
  const year = 2026;
  const [monthIndex, setMonthIndex] = useState(() => (
    new Date().getFullYear() === year ? new Date().getMonth() : 0
  ));
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const normalized = holidays.length > 0
    ? holidays.map((holiday) => ({
        date: holiday.holiday_date,
        name: holiday.name,
      }))
    : publicHolidays2026.map(([date, name]) => {
        const [day, monthName] = date.split(" ");
        const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(monthName);
        return { date: `${year}-${String(month + 1).padStart(2, "0")}-${day.padStart(2, "0")}`, name };
      });
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const monthHolidays = normalized.filter((holiday) => {
    const [holidayYear, holidayMonth] = holiday.date.split("-").map(Number);
    return holidayYear === year && holidayMonth === monthIndex + 1;
  });
  const selectedHolidays = monthHolidays.filter(
    (holiday) => Number(holiday.date.split("-")[2]) === selectedDay,
  );
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

  function changeMonth(direction: -1 | 1) {
    setMonthIndex((month) => Math.min(11, Math.max(0, month + direction)));
    setSelectedDay(null);
  }

  return (
    <div className="calendar-planner">
      <div className="planner-month-nav">
        <button
          className="icon-button"
          type="button"
          onClick={() => changeMonth(-1)}
          disabled={monthIndex === 0}
          aria-label="Previous month"
        >
          ‹
        </button>
        <h3>{monthNames[monthIndex]} {year}</h3>
        <button
          className="icon-button"
          type="button"
          onClick={() => changeMonth(1)}
          disabled={monthIndex === 11}
          aria-label="Next month"
        >
          ›
        </button>
      </div>
      <div className="planner-body">
        <div className="planner-month">
          <div className="planner-weekdays" aria-hidden="true">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span key={day}>{day}</span>)}
          </div>
          <div className="planner-days">
            {Array.from({ length: cellCount }, (_, index) => {
              const day = index - firstWeekday + 1;
              if (day < 1 || day > daysInMonth) {
                return <span className="planner-empty" key={`empty-${index}`} />;
              }
              const dayHolidays = monthHolidays.filter(
                (holiday) => Number(holiday.date.split("-")[2]) === day,
              );
              return (
                <button
                  className={`planner-day${dayHolidays.length ? " has-holiday" : ""}${selectedDay === day ? " selected" : ""}`}
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  title={dayHolidays.map((holiday) => holiday.name).join(", ") || undefined}
                  aria-label={`${monthNames[monthIndex]} ${day}${dayHolidays.length ? `: ${dayHolidays.map((holiday) => holiday.name).join(", ")}` : ""}`}
                >
                  {day}
                  {dayHolidays.length > 0 && <i aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
        <aside className="planner-agenda" aria-live="polite">
          <strong>{selectedDay ? `${monthNames[monthIndex]} ${selectedDay}` : `${monthNames[monthIndex]} holidays`}</strong>
          {selectedDay ? (
            selectedHolidays.length > 0
              ? selectedHolidays.map((holiday) => <span key={`${holiday.date}-${holiday.name}`}>{holiday.name}</span>)
              : <span className="muted">No public holiday on this date.</span>
          ) : monthHolidays.length > 0 ? (
            monthHolidays.map((holiday) => (
              <button
                className="agenda-holiday"
                key={`${holiday.date}-${holiday.name}`}
                type="button"
                onClick={() => setSelectedDay(Number(holiday.date.split("-")[2]))}
              >
                <b>{Number(holiday.date.split("-")[2])}</b>
                <span>{holiday.name}</span>
              </button>
            ))
          ) : (
            <span className="muted">No public holidays this month.</span>
          )}
        </aside>
      </div>
      <p className="calendar-legend"><i aria-hidden="true" /> Public holiday</p>
    </div>
  );
}

function BalanceCard({
  label,
  balance,
  tone,
}: {
  label: string;
  balance?: LeaveEntitlements["annual"];
  tone: "annual" | "sick" | "personal";
}) {
  return (
    <article className={`balance-card ${tone}`}>
      <span>{label}</span>
      {balance?.remaining === null ? (
        <>
          <strong>—</strong>
          <small>{balance.used} used this year</small>
        </>
      ) : (
        <>
          <strong>{balance?.remaining ?? (tone === "annual" ? 20 : tone === "sick" ? 15 : "—")}</strong>
          <small>{balance ? `${balance.used} used · ${balance.total} total` : "days remaining"}</small>
        </>
      )}
    </article>
  );
}

function RequestList({ requests }: { requests: LeaveRequest[] }) {
  if (requests.length === 0) {
    return <div className="empty"><strong>No requests yet</strong><span>Your submitted leave will appear here.</span></div>;
  }
  return (
    <div className="request-list">
      {requests.map((request) => (
        <article className="request-item" key={request.id}>
          <div className="request-date">
            <span>{formatDate(request.start_date)}</span>
            {request.start_date !== request.end_date && <small>to {formatDate(request.end_date)}</small>}
          </div>
          <div className="request-info">
            <strong>{request.leave_type}</strong>
            <span>{request.duration_days} day{request.duration_days === 1 ? "" : "s"}</span>
            {request.reason && <small>{request.reason}</small>}
            {request.hr_note && <small className="manager-note">HR: {request.hr_note}</small>}
          </div>
          <StatusBadge status={request.status} />
        </article>
      ))}
    </div>
  );
}
