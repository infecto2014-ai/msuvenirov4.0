import { useEffect, useState } from 'preact/hooks';
import type { ComponentProps } from 'preact';
import TshirtCalc from '../tshirt/TshirtCalc';
import CalcPicker from '../objects/CalcPicker';
import GarmentCalculator from './GarmentCalculator';

type Group = ComponentProps<typeof GarmentCalculator> & { label: string };
type Props = { groups: Group[] } & ComponentProps<typeof TshirtCalc>;

export default function ClothingCalculator({ groups, front, back }: Props) {
  const [kind, setKind] = useState('tshirt');
  useEffect(() => {
    const saved = history.state?.clothingKind;
    if (groups.some(group => group.kind === saved)) setKind(saved);
  }, [groups]);
  const group = groups.find(item => item.kind === kind);
  return <div class="clothing-calculator">
    <CalcPicker label="Вид изделия" groupId="garment" value={kind}
      choices={[{ id: 'tshirt', label: 'Футболка' }, ...groups.map(({ kind, label }) => ({ id: kind, label }))]}
      onChange={next => {
        history.replaceState({ ...history.state, clothingKind: next, studioPreset: null, studioTshirt: null }, '');
        setKind(next);
      }} />
    {group ? <GarmentCalculator key={kind} kind={group.kind} category={group.category} tiles={group.tiles} />
      : <TshirtCalc front={front} back={back} />}
  </div>;
}
