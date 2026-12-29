'use strict';
class HttpError extends Error{constructor(status,message,code='REQUEST_ERROR',details){super(message);this.status=status;this.code=code;this.details=details;}}
function assert(condition,status,message,code,details){if(!condition)throw new HttpError(status,message,code,details);}
module.exports={HttpError,assert};
