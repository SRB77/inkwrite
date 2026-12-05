const crypto = require("crypto");
const { query, withTransaction } = require("../config/db");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { sendBoardInvitation } = require("../services/emailService");

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const INVITATION_DAYS = Math.max(1, Number(process.env.INVITATION_EXPIRY_DAYS || 7));

const tokenHash = (token) => crypto.createHash("sha256").update(token).digest("hex");
const makeToken = () => crypto.randomBytes(32).toString("base64url");

const publicInvitation = (row) => ({
  id: row.id,
  email: row.email,
  role: row.role,
  status: row.status,
  expires_at: row.expires_at,
  created_at: row.created_at,
  board_id: row.board_id,
  board_title: row.board_title,
  inviter_name: row.inviter_name,
  email_sent: row.email_sent ?? undefined,
  preview_url: row.preview_url ?? undefined,
});

const createInvitation = asyncHandler(async (req, res) => {
  if (req.board.role !== "owner") {
    throw ApiError.forbidden("Only the owner can invite people to this whiteboard");
  }

  const email = String(req.body.email || "").trim().toLowerCase();
  const role = ["editor", "viewer"].includes(req.body.role) ? req.body.role : "editor";
  if (!EMAIL_RE.test(email)) throw ApiError.badRequest("A valid email is required");
  if (email === String(req.user.email || "").toLowerCase()) {
    throw ApiError.badRequest("You already own this whiteboard");
  }

  const memberRes = await query(
    `SELECT 1
       FROM whiteboard_members m
       JOIN users u ON u.id = m.user_id
      WHERE m.whiteboard_id = $1 AND lower(u.email) = $2
      UNION ALL
     SELECT 1
       FROM whiteboards b
       JOIN users u ON u.id = b.owner_id
      WHERE b.id = $1 AND lower(u.email) = $2`,
    [req.board.id, email],
  );
  if (memberRes.rows.length) throw ApiError.conflict("This person already has access to the whiteboard");

  await query(
    `UPDATE board_invitations
        SET status = 'expired'
      WHERE whiteboard_id = $1 AND lower(email) = $2
        AND status = 'pending' AND expires_at <= now()`,
    [req.board.id, email],
  );

  const existingRes = await query(
    `SELECT 1
       FROM board_invitations
      WHERE whiteboard_id = $1 AND lower(email) = $2
        AND status = 'pending' AND expires_at > now()`,
    [req.board.id, email],
  );
  if (existingRes.rows.length) {
    throw ApiError.conflict(
      "An active invitation is already pending for this email. You can resend or revoke it from the Share dialog.",
    );
  }

  const token = makeToken();
  const expiresAt = new Date(Date.now() + INVITATION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { rows } = await query(
    `INSERT INTO board_invitations
      (whiteboard_id, invited_by, email, role, token_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, email, role, status, expires_at, created_at`,
    [req.board.id, req.user.id, email, role, tokenHash(token), expiresAt],
  );

  const { rows: boardRows } = await query(
    "SELECT title FROM whiteboards WHERE id = $1",
    [req.board.id],
  );

  let delivery;
  try {
    delivery = await sendBoardInvitation({
      to: email,
      boardTitle: boardRows[0]?.title,
      inviterName: req.user.name,
      role,
      token,
    });
  } catch (error) {
    await query("DELETE FROM board_invitations WHERE id = $1", [rows[0].id]);
    console.error("Board invitation email failed:", error.message);
    throw new ApiError(503, "The invitation could not be sent. Please try again.");
  }

  res.status(201).json({
    invitation: publicInvitation({
      ...rows[0],
      board_id: req.board.id,
      board_title: boardRows[0]?.title,
      inviter_name: req.user.name,
      email_sent: delivery.sent,
      ...(delivery.previewUrl ? { preview_url: delivery.previewUrl } : {}),
    }),
  });
});

const listInvitations = asyncHandler(async (req, res) => {
  if (req.board.role !== "owner") {
    throw ApiError.forbidden("Only the owner can view pending invitations");
  }
  await query(
    `UPDATE board_invitations SET status = 'expired'
      WHERE whiteboard_id = $1 AND status = 'pending' AND expires_at <= now()`,
    [req.board.id],
  );
  const { rows } = await query(
    `SELECT id, email, role, status, expires_at, created_at
       FROM board_invitations
      WHERE whiteboard_id = $1 AND status = 'pending'
      ORDER BY created_at DESC`,
    [req.board.id],
  );
  res.json({ invitations: rows });
});

const getInvitation = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT i.id, i.email, i.role, i.status, i.expires_at, i.created_at,
            i.expires_at <= now() AS is_expired,
            w.id AS board_id, w.title AS board_title,
            u.name AS inviter_name
       FROM board_invitations i
       JOIN whiteboards w ON w.id = i.whiteboard_id
       JOIN users u ON u.id = i.invited_by
      WHERE i.token_hash = $1`,
    [tokenHash(req.params.token)],
  );
  const invitation = rows[0];
  if (!invitation) throw ApiError.notFound("Invitation not found or no longer available");

  if (invitation.status === "pending" && invitation.is_expired) {
    await query("UPDATE board_invitations SET status = 'expired' WHERE id = $1", [invitation.id]);
    invitation.status = "expired";
  }
  res.json({ invitation: publicInvitation(invitation) });
});

const acceptInvitation = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT i.id, i.email, i.role, i.expires_at, i.status,
            w.id AS board_id, w.title AS board_title, w.owner_id
       FROM board_invitations i
       JOIN whiteboards w ON w.id = i.whiteboard_id
      WHERE i.token_hash = $1`,
    [tokenHash(req.params.token)],
  );
  const invitation = rows[0];
  if (!invitation) throw ApiError.notFound("Invitation not found or no longer available");
  if (invitation.status !== "pending" || new Date(invitation.expires_at) <= new Date()) {
    throw ApiError.conflict("This invitation has expired or has already been used");
  }
  if (String(req.user.email || "").toLowerCase() !== invitation.email.toLowerCase()) {
    throw ApiError.forbidden(`Sign in with ${invitation.email} to accept this invitation`);
  }

  const result = await withTransaction(async (client) => {
    const accepted = await client.query(
      `UPDATE board_invitations
          SET status = 'accepted', accepted_at = now()
        WHERE id = $1 AND status = 'pending' AND expires_at > now()
        RETURNING id`,
      [invitation.id],
    );
    if (!accepted.rows.length) throw ApiError.conflict("This invitation has already been used");

    await client.query(
      `INSERT INTO whiteboard_members (whiteboard_id, user_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (whiteboard_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [invitation.board_id, req.user.id, invitation.role],
    );
    const { rows: memberRows } = await client.query(
      `SELECT u.id, u.name, u.email, u.avatar_url, m.role
         FROM whiteboard_members m
         JOIN users u ON u.id = m.user_id
        WHERE m.whiteboard_id = $1 AND m.user_id = $2`,
      [invitation.board_id, req.user.id],
    );
    return memberRows[0];
  });

  const member = result;
  const { emitToBoard } = require("../realtime");
  emitToBoard(invitation.board_id, "member:added", member);
  res.json({
    board: { id: invitation.board_id, title: invitation.board_title },
    member,
  });
});

const resendInvitation = asyncHandler(async (req, res) => {
  if (req.board.role !== "owner") {
    throw ApiError.forbidden("Only the owner can resend invitations");
  }

  const token = makeToken();
  const expiresAt = new Date(Date.now() + INVITATION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { rows } = await query(
    `UPDATE board_invitations
        SET token_hash = $1, expires_at = $2
      WHERE id = $3 AND whiteboard_id = $4 AND status = 'pending'
      RETURNING id, email, role, status, expires_at, created_at`,
    [tokenHash(token), expiresAt, req.params.invitationId, req.board.id],
  );
  if (!rows.length) {
    throw ApiError.notFound("Pending invitation not found");
  }

  const { rows: boardRows } = await query(
    "SELECT title FROM whiteboards WHERE id = $1",
    [req.board.id],
  );

  let delivery;
  try {
    delivery = await sendBoardInvitation({
      to: rows[0].email,
      boardTitle: boardRows[0]?.title,
      inviterName: req.user.name,
      role: rows[0].role,
      token,
    });
  } catch (error) {
    console.error("Board invitation email failed:", error.message);
    throw new ApiError(503, "The invitation could not be sent. Please try again.");
  }

  res.json({
    invitation: publicInvitation({
      ...rows[0],
      board_id: req.board.id,
      board_title: boardRows[0]?.title,
      inviter_name: req.user.name,
      email_sent: delivery.sent,
      ...(delivery.previewUrl ? { preview_url: delivery.previewUrl } : {}),
    }),
  });
});

const revokeInvitation = asyncHandler(async (req, res) => {
  if (req.board.role !== "owner") {
    throw ApiError.forbidden("Only the owner can revoke invitations");
  }
  const { rows } = await query(
    `UPDATE board_invitations
        SET status = 'revoked'
      WHERE id = $1 AND whiteboard_id = $2 AND status = 'pending'
      RETURNING id`,
    [req.params.invitationId, req.board.id],
  );
  if (!rows.length) {
    throw ApiError.notFound("Pending invitation not found");
  }
  res.json({ revoked: true, id: rows[0].id });
});

module.exports = {
  createInvitation,
  listInvitations,
  getInvitation,
  acceptInvitation,
  resendInvitation,
  revokeInvitation,
};
