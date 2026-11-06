const RESEND_ENDPOINT = "https://api.resend.com/emails";

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const clientUrl = () =>
  (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");

const sendBoardInvitation = async ({ to, boardTitle, inviterName, role, token }) => {
  const inviteUrl = `${clientUrl()}/invitations/${encodeURIComponent(token)}`;
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("Email delivery is not configured");
    }
    console.warn(`[email] RESEND_API_KEY/EMAIL_FROM missing. Invitation URL: ${inviteUrl}`);
    return { sent: false, previewUrl: inviteUrl };
  }

  const safeInviter = escapeHtml(inviterName || "A teammate");
  const safeBoard = escapeHtml(boardTitle || "a whiteboard");
  const safeRole = escapeHtml(role);
  const response = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `${inviterName || "A teammate"} invited you to collaborate on ${boardTitle || "a whiteboard"}`,
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#16161d;max-width:560px;margin:auto">
          <h2>You have been invited to a whiteboard</h2>
          <p><strong>${safeInviter}</strong> invited you to collaborate on <strong>${safeBoard}</strong> as an <strong>${safeRole}</strong>.</p>
          <p><a href="${inviteUrl}" style="display:inline-block;background:#246b4b;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">View invitation</a></p>
          <p style="color:#666;font-size:13px">This invitation expires in ${escapeHtml(process.env.INVITATION_EXPIRY_DAYS || "7")} days.</p>
        </div>
      `,
      text: `${inviterName || "A teammate"} invited you to collaborate on ${boardTitle || "a whiteboard"} as an ${role}. Open this link to accept: ${inviteUrl}`,
    }),
    signal: AbortSignal.timeout(10000),
  });

  let payload = {};
  try {
    payload = await response.json();
  } catch {
    // Preserve the provider status as the useful failure signal.
  }
  if (!response.ok) {
    throw new Error(payload.message || `Resend returned HTTP ${response.status}`);
  }

  return { sent: true, id: payload.id || null };
};

module.exports = { sendBoardInvitation };
