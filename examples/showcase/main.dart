import 'dart:js_interop';
import 'package:showcase/h3/types.dart' as h3;
import 'package:showcase/three/Three.dart' as three;

void main() {
  final cell = h3.latLngToCell(37.7955, -122.3937, 9);
  final disk = h3.gridDisk(cell.toJS, 1);
  print('[h3-js]   cell=$cell valid=${h3.isValidCell(cell.toJS)} res=${h3.getResolution(cell.toJS).toInt()} k1_neighbors=${disk.toDart.length}');

  final a = three.Vector3(1, 2, 3);
  final b = three.Vector3(4, 5, 6);
  final c = three.Vector3().crossVectors(a, b);
  final box = three.Box3(a, b);
  final size = box.getSize(three.Vector3());
  print('[three]   (1,2,3)x(4,5,6)=(${c.x.toInt()},${c.y.toInt()},${c.z.toInt()}) boxSize=(${size.x.toInt()},${size.y.toInt()},${size.z.toInt()})');
}
