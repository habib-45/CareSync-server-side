import { Router } from "express";
import {
  addToWishlist,
  getWishlist,
  removeFromWishlist,
  updateMe,
  uploadAvatar,
} from "../controllers/userController.js";
import { authorize, protect } from "../middleware/auth.js";

const router = Router();

router.use(protect);
router.put("/me", updateMe);
router.patch("/me", updateMe);
router.post("/me/avatar", uploadAvatar);
router.get("/me/wishlist", getWishlist);
router.post("/me/wishlist/:doctorId", authorize("patient"), addToWishlist);
router.delete("/me/wishlist/:doctorId", authorize("patient"), removeFromWishlist);

export default router;
