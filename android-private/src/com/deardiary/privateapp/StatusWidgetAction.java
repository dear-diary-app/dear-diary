package com.deardiary.privateapp;
import android.content.*;
/** Not exported. Only the widget's own taps can reach it. */
public final class StatusWidgetAction extends BroadcastReceiver{
 @Override public void onReceive(Context c,Intent i){String a=i.getAction();if("next".equals(a)){StatusWidget.next(c.getApplicationContext());return;}if(!"set".equals(a)&&!"refresh".equals(a))return;String status=null;if("set".equals(a)){String[] lb=StatusWidget.labels(c);int n=i.getIntExtra("i",-1);if(n<0||n>=lb.length)return;status=lb[n];if(!StatusWidgetApi.label(status))return;}final String chosen=status;final PendingResult pr=goAsync();new Thread(()->{try{StatusWidget.sync(c.getApplicationContext(),chosen);}finally{pr.finish();}},"status-widget").start();}
}
