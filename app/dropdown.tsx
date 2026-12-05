'use client';
import {DropdownMenu} from 'radix-ui';
import {Check,ChevronDown} from 'lucide-react';
type Option={value:string;label:string};
export default function Dropdown({label,value,onChange,options,disabled=false}:{label:string;value:string;onChange:(value:string)=>void;options:Option[];disabled?:boolean}){
 return <DropdownMenu.Root modal={false}><DropdownMenu.Trigger className="dashboard-select" aria-label={label} disabled={disabled}><span>{options.find(option=>option.value===value)?.label??value}</span><ChevronDown size={16} aria-hidden="true"/></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content className="dashboard-select-menu" align="start" sideOffset={8} collisionPadding={12} aria-label={label}><DropdownMenu.RadioGroup value={value} onValueChange={onChange}>{options.map(option=><DropdownMenu.RadioItem key={option.value} value={option.value} className="dashboard-select-option"><span>{option.label}</span><DropdownMenu.ItemIndicator><Check size={16} aria-hidden="true"/></DropdownMenu.ItemIndicator></DropdownMenu.RadioItem>)}</DropdownMenu.RadioGroup></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>;
}
