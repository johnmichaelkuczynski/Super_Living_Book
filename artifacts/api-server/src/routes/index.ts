import { Router, type IRouter } from "express";
import healthRouter from "./health";
import bookRouter from "./book";
import visitorsRouter from "./visitors";

const router: IRouter = Router();

router.use(healthRouter);
router.use(bookRouter);
router.use(visitorsRouter);

export default router;
