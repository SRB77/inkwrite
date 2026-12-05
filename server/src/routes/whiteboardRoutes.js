const express = require("express");
const { requireAuth } = require("../middleware/auth");
const {
  requireBoardAccess,
  requireEditAccess,
} = require("../middleware/whiteboardAccess");
const board = require("../controllers/whiteboardController");
const element = require("../controllers/elementController");
const { uploadImage } = require("../middleware/upload");
const uploadCtrl = require("../controllers/uploadController");
const ai = require("../controllers/aiController");
const invitation = require("../controllers/invitationController");

const router = express.Router();

router.use(requireAuth);

router.get("/", board.listBoards);
router.post("/", board.createBoard);

router.get("/:boardId", requireBoardAccess, board.getBoard);
router.patch(
  "/:boardId",
  requireBoardAccess,
  requireEditAccess,
  board.updateBoard,
);
router.delete("/:boardId", requireBoardAccess, board.deleteBoard);

router.get(
  "/:boardId/invitations",
  requireBoardAccess,
  invitation.listInvitations,
);
router.post(
  "/:boardId/invitations/:invitationId/resend",
  requireBoardAccess,
  invitation.resendInvitation,
);
router.delete(
  "/:boardId/invitations/:invitationId",
  requireBoardAccess,
  invitation.revokeInvitation,
);

router.post(
  "/:boardId/members",
  requireBoardAccess,
  invitation.createInvitation,
);
router.delete(
  "/:boardId/members/:userId",
  requireBoardAccess,
  board.removeMember,
);

router.get(
  "/:boardId/uploads/proxy",
  requireBoardAccess,
  uploadCtrl.proxyImage,
);

router.post(
  "/:boardId/uploads",
  requireBoardAccess,
  requireEditAccess,
  uploadImage,
  uploadCtrl.uploadImage,
);

router.post(
  "/:boardId/elements",
  requireBoardAccess,
  requireEditAccess,
  element.createElement,
);
router.post(
  "/:boardId/elements/bulk",
  requireBoardAccess,
  requireEditAccess,
  element.bulkCreate,
);
router.patch(
  "/:boardId/elements/:elementId",
  requireBoardAccess,
  requireEditAccess,
  element.updateElement,
);
router.delete(
  "/:boardId/elements/:elementId",
  requireBoardAccess,
  requireEditAccess,
  element.deleteElement,
);

router.post(
  "/:boardId/ai/brainstorm",
  requireBoardAccess,
  requireEditAccess,
  ai.brainstorm,
);
router.post(
  "/:boardId/ai/outline",
  requireBoardAccess,
  requireEditAccess,
  ai.outline,
);
router.post(
  "/:boardId/ai/diagram",
  requireBoardAccess,
  requireEditAccess,
  ai.diagram,
);
router.post(
  "/:boardId/ai/chart",
  requireBoardAccess,
  requireEditAccess,
  ai.chart,
);
router.post(
  "/:boardId/ai/edit",
  requireBoardAccess,
  requireEditAccess,
  ai.editSelection,
);
router.post("/:boardId/ai/summary", requireBoardAccess, ai.summary);

module.exports = router;
