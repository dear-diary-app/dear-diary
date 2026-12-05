package com.deardiary.privateapp;
import android.app.PendingIntent;import android.appwidget.*;import android.content.*;import android.view.View;import android.widget.RemoteViews;import java.text.DateFormat;import java.util.Date;
/** Home screen widget. Shows only status names. No diary, chat or other content is ever read or shown here. */
public final class StatusWidget extends AppWidgetProvider{
 static final String[] IDS={"sw_free","sw_busy","sw_working"};
 static boolean active(Context c){return StatusWidgetStore.enabled(c)&&!c.getSharedPreferences("push",0).getBoolean("friend_mode",false);}
 static PendingIntent action(Context c,int code,String a,String s){Intent i=new Intent(c,StatusWidgetAction.class).setAction(a);if(s!=null)i.putExtra("s",s);return PendingIntent.getBroadcast(c,code,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);}
 /** note: a short line such as "Updated 14:05" or "Couldn't reach the server". */
 static RemoteViews build(Context c){
  RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.status_widget);
  if(!active(c)){
   v.setTextViewText(R.id.sw_me_label,"Dear Diary");v.setTextViewText(R.id.sw_me,"");v.setTextViewText(R.id.sw_friend_label,"Turn on in Settings");v.setTextViewText(R.id.sw_friend,"");v.setTextViewText(R.id.sw_note,"Tap to open");v.setViewVisibility(R.id.sw_buttons,View.GONE);
   v.setOnClickPendingIntent(R.id.sw_root,PendingIntent.getActivity(c,1,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));return v;}
  SharedPreferences p=c.getSharedPreferences(StatusWidgetStore.CACHE,0);String me=p.getString("me",""),fr=p.getString("friend",""),fn=p.getString("name",""),note=p.getString("note","");
  v.setViewVisibility(R.id.sw_buttons,View.VISIBLE);v.setTextViewText(R.id.sw_me_label,"You");v.setTextViewText(R.id.sw_me,me.isEmpty()?"Not set":me);v.setTextViewText(R.id.sw_friend_label,fn.isEmpty()?"Friend":fn);v.setTextViewText(R.id.sw_friend,fr.isEmpty()?"Not set":fr);v.setTextViewText(R.id.sw_note,note);
  int[] ids={R.id.sw_free,R.id.sw_busy,R.id.sw_working};for(int i=0;i<3;i++){boolean on=StatusWidgetApi.CHOICES[i].equals(me);v.setInt(ids[i],"setBackgroundResource",on?R.drawable.widget_btn_on:R.drawable.widget_btn);v.setOnClickPendingIntent(ids[i],action(c,10+i,"set",StatusWidgetApi.CHOICES[i]));}
  v.setOnClickPendingIntent(R.id.sw_info,action(c,20,"refresh",null));return v;}
 static void refreshAll(Context c){AppWidgetManager m=AppWidgetManager.getInstance(c);int[] ids=m.getAppWidgetIds(new ComponentName(c,StatusWidget.class));if(ids.length>0)m.updateAppWidget(ids,build(c));}
 /** Network work, call off the main thread. Updates the cache and the widgets. */
 static void sync(Context c,String setStatus){
  if(!active(c)){refreshAll(c);return;}
  SharedPreferences.Editor e=c.getSharedPreferences(StatusWidgetStore.CACHE,0).edit();StatusWidgetApi.Result r;
  try{String token=StatusWidgetStore.read(c);r=StatusWidgetApi.call(token,setStatus==null?"get":"set",setStatus);}catch(Exception x){r=new StatusWidgetApi.Result(0,"","","");}
  if(r.ok()){e.putString("me",r.me).putString("friend",r.friend).putString("name",r.friendName).putString("note","Updated "+DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date())).commit();}
  else if(r.code==403){StatusWidgetStore.clear(c);}
  else e.putString("note",r.code==429?"Slow down a little":"Could not reach the server").commit();
  refreshAll(c);}
 @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){m.updateAppWidget(ids,build(c));final PendingResult pr=goAsync();new Thread(()->{try{sync(c,null);}finally{pr.finish();}},"status-widget").start();}
 @Override public void onEnabled(Context c){final PendingResult pr=goAsync();new Thread(()->{try{sync(c,null);}finally{pr.finish();}},"status-widget").start();}
}
