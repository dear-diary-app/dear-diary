package com.deardiary.privateapp;
import java.io.*;import java.net.*;import org.json.*;
/** The only network call the widget makes. Sends a token and, for a tap, one of three fixed words. */
final class StatusWidgetApi{
 static final String URL_="https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/status-widget";
 static final String[] CHOICES={"Free","Busy","Working"};
 /** Names the widget may ever show. Anything else is shown as "Custom status" even if a server sent it. */
 static final String[] SHOWN={"Free","Studying","Busy","Working","Can't talk right now","Prefer not to say"};
 static final class Result{final int code;final String me,friend,friendName;Result(int c,String m,String f,String n){code=c;me=m;friend=f;friendName=n;}boolean ok(){return code==200;}}
 static boolean choice(String s){for(String c:CHOICES)if(c.equals(s))return true;return false;}
 static String clean(String s){if(s==null)return"";String t=s.trim();if(t.isEmpty())return"";for(String n:SHOWN)if(n.equalsIgnoreCase(t))return n;return"Custom status";}
 static String name(String s){if(s==null)return"";String t=s.replaceAll("[\\p{Cntrl}]"," ").trim();return t.length()>24?t.substring(0,24):t;}
 static Result parse(int code,String body){if(code!=200)return new Result(code,"","","");try{JSONObject o=new JSONObject(body);if(!o.optBoolean("ok"))return new Result(403,"","","");return new Result(200,clean(o.optString("me")),clean(o.optString("friend")),name(o.optString("friendName")));}catch(Exception e){return new Result(0,"","","");}}
 /** action get, or set with a status from CHOICES. Never throws. */
 static Result call(String token,String action,String status){HttpURLConnection c=null;try{if(!token.matches("[a-f0-9]{64}")||(action.equals("set")&&!choice(status)))return new Result(400,"","","");c=(HttpURLConnection)new URL(URL_).openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(10000);c.setRequestMethod("POST");c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("Authorization","Bearer "+token);c.setDoOutput(true);JSONObject b=new JSONObject().put("action",action);if(action.equals("set"))b.put("status",status);byte[] body=b.toString().getBytes("UTF-8");c.setFixedLengthStreamingMode(body.length);try(OutputStream out=c.getOutputStream()){out.write(body);}int code=c.getResponseCode();if(code!=200)return new Result(code,"","","");try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buf=new byte[256];int n;while((n=in.read(buf))!=-1){if(out.size()+n>1024)throw new IOException();out.write(buf,0,n);}return parse(200,out.toString("UTF-8"));}}catch(Exception e){return new Result(0,"","","");}finally{if(c!=null)c.disconnect();}}
}
