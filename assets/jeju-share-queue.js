/* Keep publication pending until confirmed, independently of the itinerary save. */
(function (root) {
    const create = ({ publish, status=()=>{}, remember=()=>{}, online=()=>true, schedule=setTimeout, unschedule=clearTimeout, retries=[1000,2500,5000,10000,20000,30000] }) => {
        let wanted=0, acknowledged=0, failed=0, timer=null, busy=false;
        const arm = delay => {
            if (timer!==null) unschedule(timer);
            if (!busy && online() && wanted>acknowledged) timer=schedule(run,delay);
            else timer=null;
        };
        const run = async () => {
            timer=null;
            if (busy || wanted===acknowledged || !online()) return;
            busy=true;
            const revision=wanted;
            status('publishing');
            try {
                await publish();
                acknowledged=revision;
                failed=0;
                if (wanted===acknowledged) {
                    remember(false);
                    status('published');
                }
            } catch {
                failed++;
                status('retrying');
            } finally {
                busy=false;
                if (wanted>acknowledged) arm(failed ? retries[Math.min(failed,retries.length)-1] : 0);
            }
        };
        const request = () => {
            wanted++;
            remember(true);
            status(online()?'pending':'offline');
            arm(failed ? retries[Math.min(failed,retries.length)-1] : 100);
        };
        const wake = () => {
            if(wanted>acknowledged) {
                status(online()?'pending':'offline');
                arm(0);
            }
        };
        return {request,wake,get pending(){return wanted>acknowledged;}};
    };
    root.JejuShareQueue={create};
    if (typeof module!=='undefined' && module.exports) module.exports=root.JejuShareQueue;
})(globalThis);
