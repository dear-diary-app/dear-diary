package com.deardiary.privateapp;
import android.app.PendingIntent;import android.appwidget.*;import android.content.*;import android.view.View;import android.widget.RemoteViews;
/** Home screen widget. Shows only status names. No diary, chat or other content is ever read or shown here. */
public final class StatusWidget extends AppWidgetProvider{
 static final String[] IDS={"sw_free","sw_busy","sw_working"};
 static String[] labels(Context c){SharedPreferences p=c.getSharedPreferences(StatusWidgetStore.CACHE,0);String[] out=new String[3];for(int i=0;i<3;i++){out[i]=p.getString("b"+i,"");if(!StatusWidgetApi.label(out[i]))return StatusWidgetApi.DEFAULTS;}return out;}
 static boolean active(Context c){return StatusWidgetStore.enabled(c)&&!c.getSharedPreferences("push",0).getBoolean("friend_mode",false);}
 static PendingIntent action(Context c,int code,String a,int index){Intent i=new Intent(c,StatusWidgetAction.class).setAction(a);if(index>=0)i.putExtra("i",index);return PendingIntent.getBroadcast(c,code,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);}
 static RemoteViews build(Context c){
  RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.status_widget);
  if(!active(c)){
   v.setTextViewText(R.id.sw_me_label,"Dear Diary");v.setTextViewText(R.id.sw_me,"");v.setTextViewText(R.id.sw_friend_label,"Turn on in Settings");v.setTextViewText(R.id.sw_friend,"");v.setViewVisibility(R.id.sw_buttons,View.GONE);
   v.setOnClickPendingIntent(R.id.sw_root,PendingIntent.getActivity(c,1,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));return v;}
  SharedPreferences p=c.getSharedPreferences(StatusWidgetStore.CACHE,0);String me=p.getString("me",""),fr=p.getString("friend","");
  v.setViewVisibility(R.id.sw_buttons,View.VISIBLE);v.setTextViewText(R.id.sw_me_label,"You");v.setTextViewText(R.id.sw_me,me.isEmpty()?"Not set":me);v.setTextViewText(R.id.sw_friend_label,"Friend");v.setTextViewText(R.id.sw_friend,fr.isEmpty()?"Not set":fr);
  String[] lb=labels(c);int[] ids={R.id.sw_free,R.id.sw_busy,R.id.sw_working};for(int i=0;i<3;i++){boolean on=lb[i].equals(me);v.setTextViewText(ids[i],lb[i]);v.setInt(ids[i],"setBackgroundResource",on?R.drawable.widget_btn_on:R.drawable.widget_btn);v.setOnClickPendingIntent(ids[i],action(c,10+i,"set",i));}
  v.setOnClickPendingIntent(R.id.sw_info,action(c,20,"refresh",-1));return v;}
 static void refreshAll(Context c){AppWidgetManager m=AppWidgetManager.getInstance(c);int[] ids=m.getAppWidgetIds(new ComponentName(c,StatusWidget.class));if(ids.length>0)m.updateAppWidget(ids,build(c));}
 static void toast(Context c,String m){new android.os.Handler(android.os.Looper.getMainLooper()).post(()->android.widget.Toast.makeText(c,m,android.widget.Toast.LENGTH_SHORT).show());}
 /** Network work, call off the main thread. Updates the cache and the widgets. Taps (setStatus not null) tell the person when it failed. */
 static void sync(Context c,String setStatus){
  if(!active(c)){refreshAll(c);return;}
  StatusWidgetApi.Result r;
  try{String token=StatusWidgetStore.read(c);r=StatusWidgetApi.call(token,setStatus==null?"get":"set",setStatus);}catch(Exception x){r=new StatusWidgetApi.Result(0,"","");}
  if(r.ok())c.getSharedPreferences(StatusWidgetStore.CACHE,0).edit().putString("me",r.me).putString("friend",r.friend).putString("b0",r.buttons[0]).putString("b1",r.buttons[1]).putString("b2",r.buttons[2]).commit();
  else if(r.code==403){StatusWidgetStore.clear(c);if(setStatus!=null)toast(c,"Widget turned off. Turn it on again in Dear Diary Settings.");}
  else if(setStatus!=null)toast(c,r.code==429?"Wait a moment, then tap again.":"Could not update. Check your connection.");
  refreshAll(c);}
 @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){m.updateAppWidget(ids,build(c));final PendingResult pr=goAsync();new Thread(()->{try{sync(c,null);}finally{pr.finish();}},"status-widget").start();}
 @Override public void onEnabled(Context c){final PendingResult pr=goAsync();new Thread(()->{try{sync(c,null);}finally{pr.finish();}},"status-widget").start();}
}
