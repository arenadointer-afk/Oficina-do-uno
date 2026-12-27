package br.oficina;
public class Main extends android.app.Activity{
 protected void onCreate(android.os.Bundle b){super.onCreate(b);
  android.webkit.WebView w=new android.webkit.WebView(this);
  w.getSettings().setJavaScriptEnabled(true);w.getSettings().setAllowFileAccess(true);
  w.setSystemUiVisibility(5894);w.loadUrl("file:///android_asset/index.html");setContentView(w);}
}
