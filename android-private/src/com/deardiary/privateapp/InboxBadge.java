package com.deardiary.privateapp;
import android.app.*;import android.content.*;import android.os.Build;
final class InboxBadge {
 static final int ID=82018;static final String CHANNEL="diary_inbox_badge";
 static boolean apply(Context c,String uid,int count,long at){
  android.content.SharedPreferences p=c.getSharedPreferences("push",0);
  if(uid==null||!uid.equals(p.getString("uid",""))||p.getBoolean("friend_mode",false)||count<0||count>200||at<=0||at<p.getLong("badge_at",0))return false;
  p.edit().putLong("badge_at",at).putInt("badge_count",count).apply();
  NotificationManager nm=(NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);
  // Replace legacy category notifications, so launchers cannot add their counts.
  for(android.service.notification.StatusBarNotification n:nm.getActiveNotifications())if("diary_private".equals(n.getNotification().getChannelId()))nm.cancel(n.getId());
  if(count==0){nm.cancel(ID);return true;}
  if(!p.getBoolean("enabled",false)||Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return true;
  NotificationChannel channel=new NotificationChannel(CHANNEL,"Unread inbox",NotificationManager.IMPORTANCE_LOW);channel.setShowBadge(true);channel.setSound(null,null);channel.enableVibration(false);nm.createNotificationChannel(channel);
  Intent intent=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("route","/inbox");
  PendingIntent pi=PendingIntent.getActivity(c,ID,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  nm.notify(ID,new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle("Dear Diary").setContentText(count+" unread notification"+(count==1?"":"s")).setNumber(count).setBadgeIconType(Notification.BADGE_ICON_SMALL).setContentIntent(pi).setOnlyAlertOnce(true).setAutoCancel(false).setVisibility(Notification.VISIBILITY_SECRET).build());return true;
 }
 static void clear(Context c){c.getSharedPreferences("push",0).edit().remove("badge_at").remove("badge_count").apply();((NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(ID);}
}
