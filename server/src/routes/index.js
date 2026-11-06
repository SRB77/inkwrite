const express = require("express");
const userRoutes = require('./userRoutes');
const whiteboardRoutes = require('./whiteboardRoutes');
const authRoutes = require('./authRoutes');
const invitationRoutes = require('./invitationRoutes');

const router = express.Router();

router.get('/healthcheck',(req,res)=> res.json({status:"ok"}));
router.use("/auth", authRoutes);
router.use("/invitations", invitationRoutes);
router.use("/users",userRoutes); 
router.use("/whiteboards", whiteboardRoutes)

module.exports = router;
