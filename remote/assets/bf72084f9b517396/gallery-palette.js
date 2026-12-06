(() => {
  const domains=Object.freeze(['01','02','03','04','05','06','07','08','09','10','11','12']);
  const categories=['cinema','tv','youtube','sports'];
  // CSS owns the colors. This shared table selects the same two tokens on both clients.
  const pairs=Object.freeze(Object.fromEntries([...domains,...categories].map(id=>[
    id,Object.freeze([`--vivid-${id}`,`--vivid-${id}-end`]),
  ])));
  function id(key){
    if(categories.includes(key))return key;
    if(typeof key!=='string'||!key.includes('\n'))return '02';
    const host=key.split('\n',1)[0];
    let seed=2166136261;
    for(const char of host)seed=Math.imul(seed^char.codePointAt(0),16777619)>>>0;
    return domains[seed%domains.length];
  }
  const site=(host,title)=>`${host}\n${[...title].slice(0,80).join('')}`;
  globalThis.CouchDeckPalette=Object.freeze({id,pairs,site});
})();
