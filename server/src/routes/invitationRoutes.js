const express = require("express");
const { requireAuth } = require("../middleware/auth");
const invitation = require("../controllers/invitationController");

const router = express.Router();

router.get("/:token", invitation.getInvitation);
router.post("/:token/accept", requireAuth, invitation.acceptInvitation);

module.exports = router;
