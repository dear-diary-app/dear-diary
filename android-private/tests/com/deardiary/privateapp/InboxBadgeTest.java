package com.deardiary.privateapp;
import android.app.*;import android.content.*;import org.junit.*;import org.junit.runner.RunWith;import org.robolectric.*;import org.robolectric.annotation.Config;import static org.junit.Assert.*;
@RunWith(RobolectricTestRunner.class)@Config(sdk=28,manifest=Config.NONE)
public class InboxBadgeTest{
 Context c;NotificationManager nm;String uid="11111111-1111-4111-8111-111111111111";
 @Before public void setup(){c=RuntimeEnvironment.getApplication();c.getSharedPreferences("push",0).edit().clear().putString("uid",uid).putBoolean("enabled",true).commit();nm=(NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);nm.cancelAll();}
 @Test public void exactUnreadTotalAndQuietChannel(){assertTrue(InboxBadge.apply(c,uid,71,100));Notification n=org.robolectric.Shadows.shadowOf(nm).getNotification(InboxBadge.ID);assertEquals(71,n.number);assertEquals(Notification.VISIBILITY_SECRET,n.visibility);assertTrue(nm.getNotificationChannel(InboxBadge.CHANNEL).canShowBadge());assertEquals(NotificationManager.IMPORTANCE_LOW,nm.getNotificationChannel(InboxBadge.CHANNEL).getImportance());}
 @Test public void zeroClears(){InboxBadge.apply(c,uid,3,100);InboxBadge.apply(c,uid,0,101);assertNull(org.robolectric.Shadows.shadowOf(nm).getNotification(InboxBadge.ID));}
 @Test public void wrongAccountAndStaleIgnored(){InboxBadge.apply(c,uid,4,100);assertFalse(InboxBadge.apply(c,"other",9,110));assertFalse(InboxBadge.apply(c,uid,9,99));assertEquals(4,org.robolectric.Shadows.shadowOf(nm).getNotification(InboxBadge.ID).number);}
 @Test public void friendModeAndInvalidCountsIgnored(){c.getSharedPreferences("push",0).edit().putBoolean("friend_mode",true).commit();assertFalse(InboxBadge.apply(c,uid,4,100));c.getSharedPreferences("push",0).edit().putBoolean("friend_mode",false).commit();assertFalse(InboxBadge.apply(c,uid,201,100));assertFalse(InboxBadge.apply(c,uid,-1,100));}
 @Test public void clearResetsAccountSnapshot(){InboxBadge.apply(c,uid,4,100);InboxBadge.clear(c);assertNull(org.robolectric.Shadows.shadowOf(nm).getNotification(InboxBadge.ID));assertFalse(c.getSharedPreferences("push",0).contains("badge_at"));}
}
