// Bounded image-only input; store privately, never serve as executable content.
export function validateEvidence(value: unknown) {
 if(typeof value!=='string'||value.length>850000) throw new Error('Evidence too large or missing');
 const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!match) throw new Error('Only PNG and JPEG evidence accepted');
 const bytes=Buffer.from(match[2],'base64');
 const png=bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a';
 const jpeg=bytes.subarray(0,3).toString('hex')==='ffd8ff';
 if(!(match[1]==='png'?png:jpeg)) throw new Error('Invalid image signature');
 return {mime:`image/${match[1]}`,bytes};
}
