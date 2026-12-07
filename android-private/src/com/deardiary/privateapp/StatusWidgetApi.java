package com.deardiary.privateapp;
import java.io.*;import java.net.*;import org.json.*;
/** The only network call the widget makes. Sends a token and, for a tap, one of the person's own button labels. */
final class StatusWidgetApi{
 static final String URL_="https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/status-widget";
 static final String[] DEFAULTS={"Free","Busy","Working"};
 static final class Result{final int code;final String me,friend;final String[] buttons;Result(int c,String m,String f){this(c,m,f,DEFAULTS);}Result(int c,String m,String f,String[] b){code=c;me=m;friend=f;buttons=b;}boolean ok(){return code==200;}}
 /** A button label: 1 to 8 characters, no control characters, no edge spaces. The server decides whether it is one of the person's own labels. */
 static boolean label(String s){return s!=null&&s.length()>=1&&s.length()<=8&&s.equals(s.trim())&&!java.util.regex.Pattern.compile("\\p{Cntrl}").matcher(s).find();}
 /** 3 to 12 valid, different labels, else the defaults. */
 static String[] labels(JSONArray a){try{if(a==null||a.length()<3||a.length()>12)return DEFAULTS;String[] out=new String[a.length()];for(int i=0;i<out.length;i++){if(!(a.get(i) instanceof String))return DEFAULTS;out[i]=a.getString(i);if(!label(out[i]))return DEFAULTS;for(int j=0;j<i;j++)if(out[j].equalsIgnoreCase(out[i]))return DEFAULTS;}return out;}catch(Exception e){return DEFAULTS;}}
 /** Status text only: control characters removed, trimmed, at most 60 characters. */
 static String clean(String s){if(s==null)return"";String t=s.replaceAll("[\\p{Cntrl}]"," ").trim();return t.length()>60?t.substring(0,60):t;}
 static Result parse(int code,String body){if(code!=200)return new Result(code,"","");try{JSONObject o=new JSONObject(body);if(!o.optBoolean("ok"))return new Result(403,"","");return new Result(200,clean(o.optString("me")),clean(o.optString("friend")),labels(o.optJSONArray("buttons")));}catch(Exception e){return new Result(0,"","");}}
 /** action get, or set with one of the cached button labels. notify asks for the friend alert and is only sent for a confirmed Free tap. Never throws. */
 static Result call(String token,String action,String status,boolean notify){HttpURLConnection c=null;try{if(!token.matches("[a-f0-9]{64}")||(action.equals("set")&&!label(status)))return new Result(400,"","");c=(HttpURLConnection)new URL(URL_).openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(10000);c.setRequestMethod("POST");c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("Authorization","Bearer "+token);c.setDoOutput(true);JSONObject b=new JSONObject().put("action",action);if(action.equals("set")){b.put("status",status);if(notify)b.put("notify",true);}byte[] body=b.toString().getBytes("UTF-8");c.setFixedLengthStreamingMode(body.length);try(OutputStream out=c.getOutputStream()){out.write(body);}int code=c.getResponseCode();if(code!=200)return new Result(code,"","");try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buf=new byte[256];int n;while((n=in.read(buf))!=-1){if(out.size()+n>2048)throw new IOException();out.write(buf,0,n);}return parse(200,out.toString("UTF-8"));}}catch(Exception e){return new Result(0,"","");}finally{if(c!=null)c.disconnect();}}
}
