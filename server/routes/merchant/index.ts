import { Router } from 'express';
import { requireMerchant, requireRoles } from '../../auth';
import statsRouter from './stats';
import ordersRouter from './orders';
import menuRouter from './menu';
import tablesRouter from './tables';
import marketingRouter from './marketing';
import storeRouter from './store';
import requestsRouter from './requests';

const router = Router();

router.use(requireMerchant);
router.use(statsRouter);
router.use(ordersRouter);
router.use(menuRouter);
router.use(tablesRouter);
router.use(requestsRouter);
router.use('/coupons', requireRoles('owner', 'manager'));
router.use(marketingRouter);
router.use(storeRouter);

export default router;
