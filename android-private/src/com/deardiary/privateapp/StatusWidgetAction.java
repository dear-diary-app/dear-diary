package com.deardiary.privateapp;
import android.content.*;
/** Not exported. Only the widget's own taps can reach it. */
public final class StatusWidgetAction extends BroadcastReceiver{
 @Override public void onReceive(Context c,Intent i){Context app=c.getApplicationContext();String a=i.getAction();if("next".equals(a)){StatusWidget.next(app);return;}if(!"set".equals(a)&&!"refresh".equals(a))return;String status=null;if("set".equals(a)){String[] lb=StatusWidget.labels(app);int n=i.getIntExtra("i",-1);if(n<0||n>=lb.length)return;status=lb[n];if(!StatusWidgetApi.label(status))return;if(StatusWidget.freeLabel(status)&&!StatusWidget.confirming(app)){StatusWidget.setConfirm(app,System.currentTimeMillis()+8000);StatusWidget.refreshAll(app);StatusWidget.toast(app,"Tap again to confirm Free");return;}}StatusWidget.setConfirm(app,0);final String chosen=status;final boolean notify=status!=null&&StatusWidget.freeLabel(status);final PendingResult pr=goAsync();new Thread(()->{try{StatusWidget.sync(app,chosen,notify);}finally{pr.finish();}},"status-widget").start();}
}
