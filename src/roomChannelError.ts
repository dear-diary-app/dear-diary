// Only allowlisted detail codes become UI copy. Never display upstream bodies.
export async function roomChannelError(error:unknown,data?:{detail?:string}):Promise<string>{
 const context=(error as {context?:Response})?.context;let detail=data?.detail;
 if(!detail&&context&&typeof context.clone==='function'){try{detail=(await context.clone().json())?.detail;}catch{}}
 if(context?.status===429)return 'Too many channel requests. Wait a minute, then retry.';
 if(context?.status===401)return 'Your session expired. Reopen Dear Diary and sign in again if asked.';
 if(context?.status===403)return 'Linked Room access could not be verified. Reopen Room and try again.';
 const match=/^(UPLOADER|CHANNEL)_(FETCH_TIMEOUT|FETCH_FAILED|REDIRECT_BLOCKED|HTTP_UNAVAILABLE|PAGE_TOO_LARGE|BODY_UNAVAILABLE|PARSE_UNAVAILABLE)$/.exec(detail||'');
 if(match){const source=match[1]==='UPLOADER'?'video uploader page':'channel Videos page';const reason:Record<string,string>={FETCH_TIMEOUT:'The request timed out.',FETCH_FAILED:'The server could not connect to YouTube.',REDIRECT_BLOCKED:'YouTube redirected the request, so the lookup stopped safely.',HTTP_UNAVAILABLE:'YouTube returned an unavailable response.',PAGE_TOO_LARGE:'The response exceeded the safe size limit.',BODY_UNAVAILABLE:'The response could not be fully read.',PARSE_UNAVAILABLE:'The response did not contain readable video-list data.'};return 'Could not load the '+source+'. '+reason[match[2]]+' Retry later. ['+match[1].toLowerCase()+'/'+match[2].toLowerCase().replace(/_/g,'-')+']';}
 if(detail==='Latest upload order could not be verified.')return 'YouTube selected a different sort, so this list was not shown. Retry later.';
 if(detail==='Could not verify this video uploader.')return 'The uploader could not be verified from this video. Try another video or retry later.';
 if(detail==='Channel identity could not be verified.')return 'The channel identity could not be verified. Try another video or retry later.';
 return 'Channel videos could not load. Check your connection or retry later.';
}
