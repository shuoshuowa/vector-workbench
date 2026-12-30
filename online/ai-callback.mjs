const params=new URLSearchParams(location.search);
history.replaceState(null,'',location.pathname);
const code=params.get('code'),state=params.get('state');
const message=document.getElementById('status');
if(code&&code.length<=4096&&/^[A-Za-z0-9_-]{43}$/.test(state||'')){
  const channel=new BroadcastChannel('vq-auth-'+state);
  channel.postMessage({code,state});
  channel.close();
  message.textContent='请回到发起授权的快改窗口查看连接结果。你可以关闭此页面。';
  setTimeout(()=>window.close(),250);
}else message.textContent='授权未完成。请返回快改窗口取消或重新发起授权。';
