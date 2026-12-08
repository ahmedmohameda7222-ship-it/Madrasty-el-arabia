// Each command has its own acknowledgement. Never treat a delayed pause as a final flush.
export function voiceAcks(timeoutMs=1500){
  const pending=new Map<string,{resolve:()=>void;reject:(reason:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
  return {
    wait(kind:string,send:()=>void){
      if(pending.has(kind))return Promise.reject(new Error("voice command already pending"));
      return new Promise<void>((resolve,reject)=>{
        const timer=setTimeout(()=>{pending.delete(kind);reject(new Error("voice acknowledgement timeout"));},timeoutMs);
        pending.set(kind,{resolve,reject,timer});
        try{send();}catch(problem){clearTimeout(timer);pending.delete(kind);reject(problem);}
      });
    },
    acknowledge(kind:string){
      const command=pending.get(kind);if(!command)return;
      clearTimeout(command.timer);pending.delete(kind);command.resolve();
    },
    cancel(){
      for(const command of pending.values()){clearTimeout(command.timer);command.reject(new Error("recording cancelled"));}
      pending.clear();
    }
  };
}
