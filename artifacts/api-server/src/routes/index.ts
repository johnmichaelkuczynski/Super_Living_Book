import { Router, type IRouter } from "express";
import healthRouter from "./health";
import bookRouter from "./book";
import visitorsRouter from "./visitors";
import authRouter from "./auth";

const router: IRouter = Router();

router.use(healthRouter);
router.use(bookRouter);
router.use(visitorsRouter);
router.use(authRouter);

export default router;
