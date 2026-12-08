package com.deardiary.privateapp;
/** Fixed event descriptions only. Never formats names or private payload content. */
final class NotificationCopy{
 static String body(String type){if(type==null)return "Open Dear Diary to check your notifications.";switch(type){
 case "friend_free":return "Your friend is free now.";
 case "ask":return "11:30 PM /ask reminder: if you have not used today's question, ask before midnight IST.";
 case "writing":return "10 PM writing reminder: write today's diary before it locks at 11 PM IST.";
 case "lock":return "15 minutes left to write. Your diary locks at 11 PM IST.";
 case "open":return "A new diary page is ready. Writing is open until 11 PM IST.";
 case "published":return "It is 11 PM IST. Writing is closed and nightly reading time has begun.";
 case "chat":return "You have a new chat message. Open Dear Diary to read it.";
 case "scheduled_sent":return "Your scheduled message was sent.";
 case "activity":return "You have new activity. Open Dear Diary to see it.";
 case "capsule":return "Message from Joydeep Paul.";
 case "capsule_reminder":return "Your time capsule sends soon. Open Dear Diary to keep it waiting.";
 case "feed":return "There is new activity on a feed post.";
 default:return "Open Dear Diary to check your notifications.";}}
 static String safeRoute(String route){return "/chat".equals(route)||"/inbox".equals(route)||"/capsule".equals(route)||"/settings/capsule".equals(route)||(route!=null&&route.matches("/inbox\\?notice=[0-9a-fA-F-]{36}"))?route:"";}
 static String route(String type,String id){if("capsule".equals(type))return "/capsule";if("capsule_reminder".equals(type))return "/settings/capsule";if("activity".equals(type)&&id!=null&&id.matches("[0-9a-fA-F-]{36}"))return "/inbox?notice="+id;if("feed".equals(type)||"activity".equals(type)||java.util.Arrays.asList("open","writing","lock","published").contains(type))return "/inbox";return chat(type)?"/chat":"/inbox";}
 static boolean chat(String type){return "chat".equals(type)||"friend_free".equals(type)||"scheduled_sent".equals(type)||"ask".equals(type);}
 static int id(String type){return 1700+java.util.Arrays.asList("chat","friend_free","scheduled_sent","feed","open","writing","lock","published","ask","activity","capsule","capsule_reminder").indexOf(type);}
}
