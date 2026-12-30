'use strict';

// Keep the first video at the original location, so old readers, reels and
// gallery scans still work. One conditional write publishes the whole order.
const fail = (message='video_changed',statusCode=409) => Object.assign(Error(message),{statusCode});
const visible = v => v && !v.deleted && !v.detached;
const identifier = v => v.cutId || v.uploadId || v.objectKey?.split('/').pop().slice(0,-4);
function entries(value) {
  if (!value) return [];
  const {moreParts=[],...first} = value;
  return [first,...moreParts];
}
function title(text) {
  if (typeof text!=='string' || !text.trim() || text.length>100 || /[\u0000-\u001f\u007f]/u.test(text)) throw fail('invalid_part_title',400);
  return text.trim();
}
function target(data) {
  if (data.addTitle !== undefined) {
    if (data.partId) throw fail();
    return {addTitle:title(data.addTitle),...(data.firstTitle!=null?{firstTitle:title(data.firstTitle)}:{})};
  }
  if (data.partId != null) {
    if (typeof data.partId!=='string' || !/^[a-f0-9-]{36}$/.test(data.partId)) throw fail();
    return {partId:data.partId};
  }
  return {};
}

function shelf(records,id,initial,selection,confirmedId,manage) {
  let list=entries(initial?.value);
  const existing=confirmedId && list.find(v=>visible(v) && v.uploadId===confirmedId);
  const adding=!!selection.addTitle && !existing;
  const requested=existing ? identifier(existing) : selection.partId;
  let index=requested ? list.findIndex(v=>visible(v)&&identifier(v)===requested)
    : adding && visible(list[0]) ? list.length : 0;
  if (index<0) throw fail();
  const pending=list.findIndex(v=>v.retiredObjectKey || v.retiredThumbnailKey);
  if (pending>=0 && adding) throw fail('video_cleanup_required');
  if (manage && pending>=0 && !requested) index=pending;
  function selected(etag) {
    if (!etag) return null;
    return {etag,value:list[index] || {deleted:true}};
  }
  function info() {
    const items=list.filter(visible);
    if (!items.length || (items.length===1 && !items[0].partTitle)) return {};
    return {partId:identifier(list[index]),playlist:items.map(v=>({
      id:identifier(v),title:v.partTitle || v.question || '',duration:v.cut?v.cut.end-v.cut.start:v.duration
    }))};
  }
  async function commit(signal) {
    const [first,...rest]=list;
    const result=await records.write(id,rest.length?{...first,moreParts:rest}:first,initial?.etag,signal);
    initial=result;
    return selected(result.etag);
  }
  const store={
    readSource(key,signal) {
      return key.key===id.key ? initial : records.read(key,signal);
    },
    async read(key,signal) {
      if (key.key!==id.key) return records.read(key,signal);
      const current=await records.read(id,signal);
      const latest=entries(current?.value);
      const item=latest.find(v=>v.uploadId===confirmedId && confirmedId) || latest[index];
      return item && {etag:current.etag,value:item};
    },
    async write(key,value,etag,signal) {
      if (id.key!==key.key || (initial?.etag||null)!==(etag||null)) throw fail();
      const previous=list[index];
      if (adding && index>0 && !list[0].partTitle) list[0].partTitle=selection.firstTitle||list[0].question;
      const label=adding?selection.addTitle:visible(previous)?previous.partTitle:undefined;
      list[index]=label?{...value,partTitle:label}:value;
      // Hide a retired upload immediately and discard its placeholder once
      // cleanup is done. A detached clip can still own an archive source.
      if (list.length>1 && !visible(value) && !value.retiredObjectKey && !(value.detached && value.objectKey)) {
        list.splice(index,1);
        index=Math.min(index,list.length-1);
      }
      const selected=list[index];
      list.sort((a,b)=>Number(visible(b))-Number(visible(a)));
      index=visible(selected)||selected.retiredObjectKey ? list.indexOf(selected) : 0;
      return commit(signal);
    }
  };
  async function edit(data,signal) {
    if (!visible(list[index]) || pending>=0 || data.expectedRevision!==initial.etag) throw fail();
    const next=index+(data.move??0);
    if (![0,1,-1].includes(data.move??0) || !visible(list[next])) throw fail();
    list[index].partTitle=title(data.title);
    [list[index],list[next]]=[list[next],list[index]];
    index=next;
    try { return await commit(signal); }
    catch(error) {
      if ([409,412].includes(error.$metadata?.httpStatusCode)) throw fail();
      throw error;
    }
  }
  return {store,info,edit,selected:selected(initial?.etag)};
}
module.exports={target,shelf,entries,identifier};
