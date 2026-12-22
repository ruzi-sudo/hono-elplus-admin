import { OpenAPIHono } from '@hono/zod-openapi';
import { validatorParamsHook } from '../../common/validator';
import * as routes from './auth.routes';
import * as authService from '../../service/auth.service';
import { getClientIp } from '../../service/ip.service';
import { checkRateLimit } from '../../service/redis.service';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

const LOGIN_RATE_LIMIT = 20;
const LOGIN_RATE_WINDOW_SECONDS = 5 * 60;
const REGISTER_RATE_LIMIT = 10;
const REGISTER_RATE_WINDOW_SECONDS = 15 * 60;

function getErrorStatus(error: unknown): ContentfulStatusCode {
  if (!error || typeof error !== 'object') return 400;
  const candidate = 'statusCode' in error
    ? error.statusCode
    : 'status' in error
      ? error.status
      : undefined;
  return typeof candidate === 'number' && candidate >= 200 && candidate <= 599
    ? candidate as ContentfulStatusCode
    : 400;
}

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.login, async (c) => {
  const body = c.req.valid('json');
  const ip = getClientIp(c);
  const rate = await checkRateLimit(
    'login',
    `${ip}:${body.username.trim().toLowerCase()}`,
    LOGIN_RATE_LIMIT,
    LOGIN_RATE_WINDOW_SECONDS,
  );
  if (!rate.allowed) {
    return c.json(
      { code: 10006, message: '登录尝试过于频繁，请稍后再试', data: {} },
      429,
    );
  }
  try {
    const data = await authService.login(body.username, body.password, c.req.raw, {
      ip,
      ua: c.req.header('user-agent') || '',
    });
    return c.json({ code: 0, message: '操作成功', data });
  } catch (err: any) {
    return c.json({ code: err.code || 10001, message: err.message, data: {} }, getErrorStatus(err));
  }
});

route.openapi(routes.register, async (c) => {
  const body = c.req.valid('json');
  const ip = getClientIp(c);
  const rate = await checkRateLimit(
    'register',
    ip,
    REGISTER_RATE_LIMIT,
    REGISTER_RATE_WINDOW_SECONDS,
  );
  if (!rate.allowed) {
    return c.json(
      { code: 10006, message: '注册请求过于频繁，请稍后再试', data: {} },
      429,
    );
  }
  try {
    const data = await authService.register(body.username, body.email, body.password, body.confirmPassword);
    return c.json({ code: 0, message: '注册成功', data });
  } catch (err: any) {
    return c.json({ code: err.code || 10001, message: err.message || '注册失败', data: {} }, getErrorStatus(err));
  }
});

route.openapi(routes.refreshToken, async (c) => {
  const body = c.req.valid('json');
  try {
    const data = await authService.refreshToken(body.refreshToken, c.req.raw);
    return c.json({ code: 0, message: '操作成功', data });
  } catch (err: any) {
    return c.json({ code: err.code || 10001, message: err.message, data: {} }, getErrorStatus(err));
  }
});
