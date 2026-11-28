// Recover HTTP status without exposing arbitrary server HTML or response bodies.
export function roomSearchError(error:unknown):string{
 const status=(error as {context?:{status?:number}})?.context?.status;
 if(status===429)return 'Too many searches in a short time. Wait a minute, then try again, or paste a YouTube link.';
 if(status===401)return 'Your session could not be verified. Reopen Dear Diary and sign in again if asked.';
 if(status===403)return 'Search could not verify your linked Room access. Reopen Room and try again.';
 if(status===400)return 'Enter a search between 2 and 120 characters.';
 if(status===503)return 'YouTube search is temporarily unavailable. Try again shortly, or paste a YouTube video link.';
 return 'Could not reach YouTube search. Check your connection and try again, or paste a YouTube link.';
}
