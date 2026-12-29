import {
  Body,
  Controller,
  Get,
  HttpException,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';

// AutoEdit (fork addition, see AUTOEDIT.md): the video editor page calls these
// routes with the user's Postiz session; they are forwarded to the AutoEdit
// service over the internal network with a service token, so the browser never
// talks to AutoEdit directly and there is no second login.
//
//   AUTOEDIT_INTERNAL_URL   e.g. http://autoedit:8000
//   AUTOEDIT_SERVICE_TOKEN  same value as POSTIZ_SERVICE_TOKEN in autoedit/.env

const ID = /^job_[0-9a-f]{12}$/;
const RENDER_ID = /^render_[0-9a-f]{12}$/;

@ApiTags('AutoEdit')
@Controller('/autoedit')
export class AutoEditController {
  private async forward(
    res: Response,
    path: string,
    init?: { method: 'POST'; body: unknown }
  ) {
    const base = process.env.AUTOEDIT_INTERNAL_URL?.replace(/\/$/, '');
    const token = process.env.AUTOEDIT_SERVICE_TOKEN;
    if (!base || !token) {
      throw new HttpException({ error: 'The video editor is not configured' }, 503);
    }

    let upstream: globalThis.Response;
    try {
      upstream = await fetch(`${base}/service/api${path}`, {
        method: init?.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init ? JSON.stringify(init.body ?? {}) : undefined,
        signal: AbortSignal.timeout(120_000),
      });
    } catch (err) {
      throw new HttpException({ error: 'The video editor is not reachable' }, 502);
    }

    const text = await upstream.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: 'Unexpected answer from the video editor' };
    }
    res.status(upstream.ok ? 200 : upstream.status);
    return data;
  }

  private id(value: string, pattern: RegExp) {
    if (!pattern.test(value)) {
      throw new HttpException({ error: 'Unknown id' }, 400);
    }
    return value;
  }

  @Get('/library')
  library(
    @Res({ passthrough: true }) res: Response,
    @Query('search') search?: string
  ) {
    const q = search ? `?search=${encodeURIComponent(String(search).slice(0, 100))}` : '';
    return this.forward(res, `/library${q}`);
  }

  @Get('/activity')
  activity(
    @Res({ passthrough: true }) res: Response,
    @Query('editId') editId?: string
  ) {
    const q = editId && ID.test(editId) ? `?editId=${editId}` : '';
    return this.forward(res, `/activity${q}`);
  }

  @Get('/channels')
  channels(@Res({ passthrough: true }) res: Response) {
    return this.forward(res, '/channels');
  }

  @Get('/edits')
  edits(@Res({ passthrough: true }) res: Response) {
    return this.forward(res, '/edits');
  }

  @Post('/edits')
  createEdit(
    @Res({ passthrough: true }) res: Response,
    @Body() body: Record<string, unknown>
  ) {
    return this.forward(res, '/edits', { method: 'POST', body });
  }

  @Get('/edits/:id')
  edit(@Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forward(res, `/edits/${this.id(id, ID)}`);
  }

  @Get('/edits/:id/preview')
  preview(
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Query('aspect') aspect?: string
  ) {
    const a = ['9:16', '1:1', '4:5', '16:9', 'original'].includes(String(aspect)) ? String(aspect) : '9:16';
    return this.forward(res, `/edits/${this.id(id, ID)}/preview?aspect=${encodeURIComponent(a)}`);
  }

  @Post('/edits/:id/name')
  rename(
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    return this.forward(res, `/edits/${this.id(id, ID)}/name`, {
      method: 'POST',
      body: { name: body?.name },
    });
  }

  @Post('/edits/:id/duplicate')
  duplicate(
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    return this.forward(res, `/edits/${this.id(id, ID)}/duplicate`, {
      method: 'POST',
      body: { name: body?.name },
    });
  }

  @Post('/edits/:id/delete')
  remove(@Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forward(res, `/edits/${this.id(id, ID)}/delete`, {
      method: 'POST',
      body: {},
    });
  }

  @Post('/edits/:id/cuts')
  cuts(
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    return this.forward(res, `/edits/${this.id(id, ID)}/cuts`, {
      method: 'POST',
      body,
    });
  }

  @Post('/edits/:id/renders')
  render(
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    return this.forward(res, `/edits/${this.id(id, ID)}/renders`, {
      method: 'POST',
      body,
    });
  }

  @Post('/edits/:id/renders/:renderId/postiz')
  sendToPostiz(
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Param('renderId') renderId: string,
    @Body() body: Record<string, unknown>
  ) {
    return this.forward(
      res,
      `/edits/${this.id(id, ID)}/renders/${this.id(renderId, RENDER_ID)}/postiz`,
      { method: 'POST', body }
    );
  }
}
