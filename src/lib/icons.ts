import {
  AirVent, Beaker, Box, Boxes, Cable, Container, Cpu, Droplets, Fan, FlaskConical, Flame, Gauge, Heater, Lamp,
  Leaf, Lightbulb, Microscope, Package, Pipette, Plug, Ruler, Scissors, Shapes, Snowflake, Sprout, Tent,
  Thermometer, Timer, Waves, Wind, Wrench, Zap, type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Lightbulb, Lamp, Tent, Container, Fan, AirVent, Wind, Droplets, Waves, Gauge, Microscope, Ruler, Zap, Plug, Cable,
  Cpu, Timer, Thermometer, Heater, Snowflake, Flame, Wrench, Scissors, FlaskConical, Beaker, Pipette, Sprout, Leaf,
  Package, Boxes, Shapes, Box,
};

export function categoryIcon(name: string | undefined): LucideIcon {
  return (name && CATEGORY_ICONS[name]) || Box;
}

export const SWATCHES = [
  '#3ecf8e', '#22c55e', '#84cc16', '#facc15', '#f5b83d', '#f97352', '#ef4444', '#e879a6',
  '#c084fc', '#8b7cf6', '#4fa3f7', '#3b82f6', '#38bdf8', '#5ec2c9', '#a3a3ad', '#71717a',
];
