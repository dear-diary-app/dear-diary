package com.deardiary.privateapp;
import android.app.PendingIntent;import android.appwidget.*;import android.content.*;import android.view.View;import android.widget.RemoteViews;
/** Home screen widget. Shows only status names. No diary, chat or other content is ever read or shown here. */
public final class StatusWidget extends AppWidgetProvider{
 static final String[] IDS={"sw_free","sw_busy","sw_working"};
 /** The person's own labels (3 to 12), cached from the server; defaults if missing or damaged. */
 static String[] labels(Context c){String raw=c.getSharedPreferences(StatusWidgetStore.CACHE,0).getString("buttons","");if(raw.isEmpty())return StatusWidgetApi.DEFAULTS;String[] out=raw.split("\n",-1);if(out.length<3||out.length>12)return StatusWidgetApi.DEFAULTS;for(int i=0;i<out.length;i++){if(!StatusWidgetApi.label(out[i]))return StatusWidgetApi.DEFAULTS;for(int j=0;j<i;j++)if(out[j].equalsIgnoreCase(out[i]))return StatusWidgetApi.DEFAULTS;}return out;}
 static int pages(int n){return (n+2)/3;}
 /** Which group of 3 is showing. Local only, never sent anywhere. */
 static int page(Context c,int n){int p=c.getSharedPreferences(StatusWidgetStore.CACHE,0).getInt("page",0);int t=pages(n);return p<0||p>=t?0:p;}
 static boolean active(Context c){return StatusWidgetStore.enabled(c)&&!c.getSharedPreferences("push",0).getBoolean("friend_mode",false);}
 /** A label that would set the status the friend alert watches for. */
 static boolean freeLabel(String s){return s!=null&&s.trim().equalsIgnoreCase("free");}
 /** Free needs a second tap within this window so a stray tap never pings the friend. Local only, never sent anywhere. */
 static boolean confirming(Context c){return System.currentTimeMillis()<c.getSharedPreferences(StatusWidgetStore.CACHE,0).getLong("free_until",0);}
 static void setConfirm(Context c,long until){c.getSharedPreferences(StatusWidgetStore.CACHE,0).edit().putLong("free_until",until).commit();}
 static PendingIntent action(Context c,int code,String a,int index){Intent i=new Intent(c,StatusWidgetAction.class).setAction(a);if(index>=0)i.putExtra("i",index);return PendingIntent.getBroadcast(c,code,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);}
 static RemoteViews build(Context c){
  RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.status_widget);
  if(!active(c)){
   v.setTextViewText(R.id.sw_me_label,"Dear Diary");v.setTextViewText(R.id.sw_me,"");v.setTextViewText(R.id.sw_friend_label,"Turn on in Settings");v.setTextViewText(R.id.sw_friend,"");v.setViewVisibility(R.id.sw_buttons,View.GONE);v.setViewVisibility(R.id.sw_next,View.GONE);
   v.setOnClickPendingIntent(R.id.sw_root,PendingIntent.getActivity(c,1,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));return v;}
  SharedPreferences p=c.getSharedPreferences(StatusWidgetStore.CACHE,0);String me=p.getString("me",""),fr=p.getString("friend","");
  v.setViewVisibility(R.id.sw_buttons,View.VISIBLE);v.setTextViewText(R.id.sw_me_label,"You");v.setTextViewText(R.id.sw_me,me.isEmpty()?"Not set":me);v.setTextViewText(R.id.sw_friend_label,"Friend");v.setTextViewText(R.id.sw_friend,fr.isEmpty()?"Not set":fr);
  String[] lb=labels(c);int pg=page(c,lb.length);boolean cf=confirming(c);int[] ids={R.id.sw_free,R.id.sw_busy,R.id.sw_working};for(int i=0;i<3;i++){int k=pg*3+i;if(k>=lb.length){v.setViewVisibility(ids[i],View.INVISIBLE);v.setOnClickPendingIntent(ids[i],null);continue;}boolean ask=cf&&freeLabel(lb[k]);boolean on=ask||lb[k].equals(me);v.setViewVisibility(ids[i],View.VISIBLE);v.setTextViewText(ids[i],ask?"Sure?":lb[k]);if(ask)v.setContentDescription(ids[i],"Tap again to confirm "+lb[k]+". Your friend will be notified.");v.setInt(ids[i],"setBackgroundResource",on?R.drawable.widget_btn_on:R.drawable.widget_btn);v.setOnClickPendingIntent(ids[i],action(c,10+k,"set",k));}
  if(lb.length>3){v.setViewVisibility(R.id.sw_next,View.VISIBLE);v.setContentDescription(R.id.sw_next,"Next buttons, page "+(pg+1)+" of "+pages(lb.length));v.setOnClickPendingIntent(R.id.sw_next,action(c,41,"next",-1));}else v.setViewVisibility(R.id.sw_next,View.GONE);
  v.setOnClickPendingIntent(R.id.sw_info,action(c,40,"refresh",-1));return v;}
 /** Arrow tap: local only, no network. Wraps around. */
 static void next(Context c){if(!active(c))return;int n=labels(c).length;SharedPreferences p=c.getSharedPreferences(StatusWidgetStore.CACHE,0);p.edit().putInt("page",(page(c,n)+1)%pages(n)).commit();refreshAll(c);}
 static void refreshAll(Context c){AppWidgetManager m=AppWidgetManager.getInstance(c);int[] ids=m.getAppWidgetIds(new ComponentName(c,StatusWidget.class));if(ids.length>0)m.updateAppWidget(ids,build(c));}
 static void toast(Context c,String m){new android.os.Handler(android.os.Looper.getMainLooper()).post(()->android.widget.Toast.makeText(c,m,android.widget.Toast.LENGTH_SHORT).show());}
 /** Network work, call off the main thread. Updates the cache and the widgets. Taps (setStatus not null) tell the person when it failed. */
 static void sync(Context c,String setStatus,boolean notify){
  if(!active(c)){refreshAll(c);return;}
  StatusWidgetApi.Result r;
  try{String token=StatusWidgetStore.read(c);r=StatusWidgetApi.call(token,setStatus==null?"get":"set",setStatus,notify);}catch(Exception x){r=new StatusWidgetApi.Result(0,"","");}
  if(r.ok())c.getSharedPreferences(StatusWidgetStore.CACHE,0).edit().putString("me",r.me).putString("friend",r.friend).putString("buttons",android.text.TextUtils.join("\n",r.buttons)).commit();
  else if(r.code==403){StatusWidgetStore.clear(c);if(setStatus!=null)toast(c,"Widget turned off. Turn it on again in Dear Diary Settings.");}
  else if(setStatus!=null)toast(c,r.code==429?"Wait a moment, then tap again.":"Could not update. Check your connection.");
  refreshAll(c);}
 @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){m.updateAppWidget(ids,build(c));final PendingResult pr=goAsync();new Thread(()->{try{sync(c,null,false);}finally{pr.finish();}},"status-widget").start();}
 @Override public void onEnabled(Context c){final PendingResult pr=goAsync();new Thread(()->{try{sync(c,null,false);}finally{pr.finish();}},"status-widget").start();}
}
