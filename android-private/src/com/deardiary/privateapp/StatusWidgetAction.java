package com.deardiary.privateapp;
import android.content.*;
/** Not exported. Only the widget's own taps can reach it. */
public final class StatusWidgetAction extends BroadcastReceiver{
 @Override public void onReceive(Context c,Intent i){String a=i.getAction(),s=i.getStringExtra("s");if("set".equals(a)&&!StatusWidgetApi.choice(s))return;if(!"set".equals(a)&&!"refresh".equals(a))return;final String status="set".equals(a)?s:null;final PendingResult pr=goAsync();new Thread(()->{try{StatusWidget.sync(c.getApplicationContext(),status);}finally{pr.finish();}},"status-widget").start();}
}
