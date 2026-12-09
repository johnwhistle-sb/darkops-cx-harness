export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const visitor = getVisitor(request);
      if (url.pathname === '/api/final-tone') return await auditReplyTone(request,env,AUDIT_TONES);
      if (url.pathname.startsWith('/api/final-room/')) {
        return await finalRoomRoute(request, url, env, visitor);
      }
      if (request.method !== 'GET') fail(405, '지원하지 않는 요청입니다.');
      if (url.pathname === '/' || url.pathname === '/final') {
        url.pathname = '/final/';
        return Response.redirect(url.toString(), 308);
      }
      const asset = Object.hasOwn(ASSETS, url.pathname) && ASSETS[url.pathname];
      if (!asset) fail(404, '페이지를 찾을 수 없습니다.');
      const [type, body] = asset;
      const isPage = url.pathname === '/final/' || url.pathname === '/final/index.html';
      return output(body, 200, type, isPage && !visitor ? crypto.randomUUID() : null);
    } catch (error) {
      return asJson({error:error.status ? error.message : '집계 저장소에 연결할 수 없습니다.'},error.status || 500);
    }
  }
};
