// Global game context shared by all modules
export const G = {
  S: null,          // persistent save state
  Q: null,          // active quality settings
  dim: null,        // active dimension
  time: 0,          // real elapsed seconds
  frame: 0,
  paused: false,
  uiOpen: 0,        // number of modal panels open
  pois: {},         // named points of interest {id:{dim,x,y,z,name}}
  interactables: [],
};
