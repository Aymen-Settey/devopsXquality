import React, { useEffect, useState } from 'react';
import { Cloud, Droplets, Wind, Thermometer } from 'lucide-react';
import { fetchWeather } from '../services/apiService';

interface WeatherWidgetProps {
  lat: number;
  lng: number;
  groveName: string;
}

interface WeatherData {
  current: {
    temp: number;
    feelsLike: number;
    humidity: number;
    windSpeed: number;
    description: string;
    icon: string;
  };
  forecast: Array<{
    date: string;
    tempMin: number;
    tempMax: number;
    humidity: number;
    description: string;
    icon: string;
    rain: number;
  }>;
}

// Cache weather data for 15 minutes to avoid redundant API calls
const weatherCache: Record<string, { data: WeatherData; timestamp: number }> = {};
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

export const WeatherWidget: React.FC<WeatherWidgetProps> = ({ lat, lng, groveName }) => {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = weatherCache[key];
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      setWeather(cached.data);
      return;
    }

    setLoading(true);
    fetchWeather(lat, lng)
      .then((data) => {
        weatherCache[key] = { data, timestamp: Date.now() };
        setWeather(data);
      })
      .catch((err) => console.error('Weather fetch error:', err))
      .finally(() => setLoading(false));
  }, [lat, lng]);

  if (loading) {
    return (
      <div className="text-xs text-slate-400 text-center py-3">Loading weather...</div>
    );
  }

  if (!weather) return null;

  const { current, forecast } = weather;

  return (
    <div>
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-2">
        Weather at {groveName}
      </p>

      {/* Current conditions */}
      <div className="flex items-center gap-3 p-2.5 bg-blue-50 dark:bg-blue-900/20 rounded-lg mb-2">
        <img
          src={`https://openweathermap.org/img/wn/${current.icon}@2x.png`}
          alt={current.description}
          className="w-12 h-12"
        />
        <div className="flex-1">
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-bold text-slate-800 dark:text-white">
              {Math.round(current.temp)}°C
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
              {current.description}
            </span>
          </div>
          <div className="flex gap-3 mt-1 text-[10px] text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-0.5">
              <Thermometer className="w-3 h-3" />
              Feels {Math.round(current.feelsLike)}°
            </span>
            <span className="flex items-center gap-0.5">
              <Droplets className="w-3 h-3" />
              {current.humidity}%
            </span>
            <span className="flex items-center gap-0.5">
              <Wind className="w-3 h-3" />
              {current.windSpeed} m/s
            </span>
          </div>
        </div>
      </div>

      {/* 5-day forecast */}
      <div className="grid grid-cols-5 gap-1">
        {forecast.slice(0, 5).map((day) => (
          <div
            key={day.date}
            className="text-center p-1.5 rounded-lg bg-slate-50 dark:bg-slate-700/30"
          >
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
              {new Date(day.date + 'T12:00').toLocaleDateString('en', { weekday: 'short' })}
            </p>
            <img
              src={`https://openweathermap.org/img/wn/${day.icon}.png`}
              alt={day.description}
              className="w-8 h-8 mx-auto"
            />
            <p className="text-[10px] font-medium text-slate-700 dark:text-slate-300">
              {Math.round(day.tempMax)}° <span className="text-slate-400">{Math.round(day.tempMin)}°</span>
            </p>
            {day.rain > 0 && (
              <p className="text-[9px] text-blue-500 flex items-center justify-center gap-0.5">
                <Droplets className="w-2.5 h-2.5" />
                {day.rain.toFixed(1)}mm
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
