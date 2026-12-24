import { Router, type IRouter } from "express";
import healthRouter from "./health";
import bookRouter from "./book";

const router: IRouter = Router();

router.use(healthRouter);
router.use(bookRouter);

export default router;
